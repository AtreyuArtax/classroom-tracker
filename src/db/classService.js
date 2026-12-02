/**
 * src/db/classService.js
 *
 * Public API for the `classes` object store.
 *
 * CLAUDE.md §4 — exact function signatures required:
 *   getAllClasses()
 *   getClass(classId)
 *   saveClass(classObj)
 *   updateStudentSeat(classId, studentId, seat)
 *   setStudentActiveState(classId, studentId, activeStateObj)
 *   clearStudentActiveState(classId, studentId)
 *   importRoster(classId, studentsArray)
 *   setStudentLate(classId, studentId, lateMs)
 *   clearStudentLate(classId, studentId)
 *   patchStudent(classId, studentId, updates)
 *   updateStudentNote(classId, studentId, note)
 */

import { getDB } from './index.js'
import { hasUnsyncedChanges, createSafetySnapshot } from './eventService.js'
import { getCurrentSchoolYear, getCurrentSemester } from '../utils/dates.js'
import { CURRENT_SCHEMA } from './migrations.js'
import { classMatchesGroup, resolveSingleElementaryGrade, resolveSingleSecondaryCourseCode } from '../utils/rosterCsvImport.js'

// ─── public API ───────────────────────────────────────────────────────────────

/**
 * Synchronizes a class's isSplitClass, courseSections, and courseCode based on
 * the active (non-archived) students in the class.
 *
 * @param {Object} cls The class object to sync in-place
 * @returns {Object} The updated class object
 */
export function syncClassSections(cls) {
    if (!cls || !cls.students) return cls
    if (cls.classType === 'elementary') {
        cls.isSplitClass = false
        cls.courseSections = []
        return cls
    }

    const uniqueCourses = new Set(
        Object.values(cls.students)
            .filter(s => !s.archived && s.courseCode && s.courseCode.trim())
            .map(s => s.courseCode.trim())
    )

    if (uniqueCourses.size > 1) {
        cls.isSplitClass = true
        cls.courseSections = Array.from(uniqueCourses).sort()
    } else if (uniqueCourses.size === 1) {
        cls.isSplitClass = false
        cls.courseSections = Array.from(uniqueCourses)
        if (cls.courseCode && cls.courseCode.includes('/')) {
            cls.courseCode = Array.from(uniqueCourses)[0]
        }
    } else {
        cls.isSplitClass = false
        cls.courseSections = []
    }
    return cls
}

/**
 * Returns an array of all class records.
 *
 * @returns {Promise<Array<Object>>}
 */
export async function getAllClasses() {
    const db = await getDB()
    const classes = await db.getAll('classes')
    for (const cls of classes) {
        if (cls && cls.students && cls.classType !== 'elementary') {
            const prevSplit = cls.isSplitClass
            const prevSecs = JSON.stringify(cls.courseSections || [])
            const prevCode = cls.courseCode
            syncClassSections(cls)
            if (cls.isSplitClass !== prevSplit || JSON.stringify(cls.courseSections || []) !== prevSecs || cls.courseCode !== prevCode) {
                await db.put('classes', JSON.parse(JSON.stringify(cls)))
            }
        } else if (cls && cls.students && cls.classType === 'elementary') {
            const singleGrade = resolveSingleElementaryGrade(cls)
            if (singleGrade) {
                let changed = false
                for (const s of Object.values(cls.students)) {
                    if (s && !s.archived && !(s.gradeLevel || '').toString().trim()) {
                        s.gradeLevel = singleGrade
                        changed = true
                    }
                }
                if (changed) {
                    await db.put('classes', JSON.parse(JSON.stringify(cls)))
                }
            }
        }
    }
    return classes
}

/**
 * Returns a single class record by classId, or undefined if not found.
 *
 * @param {string} classId
 * @returns {Promise<Object|undefined>}
 */
export async function getClass(classId) {
    const db = await getDB()
    const cls = await db.get('classes', classId)
    if (cls && cls.students && cls.classType !== 'elementary') {
        const prevSplit = cls.isSplitClass
        const prevSecs = JSON.stringify(cls.courseSections || [])
        const prevCode = cls.courseCode
        syncClassSections(cls)
        if (cls.isSplitClass !== prevSplit || JSON.stringify(cls.courseSections || []) !== prevSecs || cls.courseCode !== prevCode) {
            await db.put('classes', JSON.parse(JSON.stringify(cls)))
        }
    }
    return cls
}

/**
 * Inserts or fully replaces a class record.
 * The caller is responsible for providing all required fields.
 *
 * @param {Object} classObj  Must include classId, name, periodNumber, students map.
 * @returns {Promise<void>}
 */
export async function saveClass(classObj) {
    const db = await getDB()
    syncClassSections(classObj)
    const plain = JSON.parse(JSON.stringify(classObj))
    await db.put('classes', plain)
    hasUnsyncedChanges.value = true
}

/**
 * Updates a student's seat assignment within a class.
 * seat = { row: number, col: number } | null (null = unassigned to roster pool)
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {{ row: number, col: number } | null} seat
 * @returns {Promise<void>}
 */
export async function updateStudentSeat(classId, studentId, seat) {
    await patchStudent(classId, studentId, { seat })
}

/**
 * Updates multiple student seats in a single atomic IndexedDB transaction.
 *
 * @param {string} classId
 * @param {Object.<string, {row: number, col: number}|null>} seatMap { studentId: seatObj }
 * @returns {Promise<void>}
 */
export async function updateMultipleStudentSeats(classId, seatMap) {
    if (!classId || !seatMap || Object.keys(seatMap).length === 0) return
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls || !cls.students) return

    for (const [studentId, newSeat] of Object.entries(seatMap)) {
        if (cls.students[studentId]) {
            cls.students[studentId].seat = newSeat ? { ...newSeat } : null
        }
    }
    try {
        await store.put(cls)
    } catch {
        await store.put(JSON.parse(JSON.stringify(cls)))
    }
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Internal helper to update a single student's activeStates in IndexedDB without
 * serializing the entire class record via JSON.parse(JSON.stringify).
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {(states: Object, student: Object) => void} updater
 * @param {{ required?: boolean }} options
 * @returns {Promise<void>}
 */
async function _updateStudentActiveStates(classId, studentId, updater, { required = false } = {}) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    const st = cls?.students?.[studentId]
    if (!st) {
        await tx.done
        if (required) throw new Error('Student not found')
        return
    }

    if (!st.activeStates) {
        st.activeStates = { isOut: false, outTime: null, isAbsent: false, lateMs: null }
    }
    updater(st.activeStates, st)

    try {
        await store.put(cls)
    } catch {
        await store.put(JSON.parse(JSON.stringify(cls)))
    }
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Sets the activeStates sub-object for a student.
 * Used when toggling a student OUT (washroom, etc.).
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {Object} activeStateObj
 * @returns {Promise<void>}
 */
export async function setStudentActiveState(classId, studentId, activeStateObj) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        Object.assign(states, activeStateObj)
    })
}

/**
 * Clears activeStates, resetting a student to the in-room default.
 * Used when toggling a student back IN.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function clearStudentActiveState(classId, studentId) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        states.isOut = false
        states.outTime = null
        states.isAbsent = false
        states.lateMs = null
    })
}

/**
 * Sets the period start time for a class.
 *
 * @param {string} classId
 * @param {string} timeString HH:MM format
 * @returns {Promise<void>}
 */
export async function setPeriodStartTime(classId, timeString) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    
    if (!cls) throw new Error(`Class not found: ${classId}`)

    cls.periodStartTime = timeString
    try {
        await store.put(cls)
    } catch {
        await store.put(JSON.parse(JSON.stringify(cls)))
    }
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Marks a student as absent.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function setStudentAbsent(classId, studentId) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        states.isAbsent = true
        states.lateMs = null // Mutual exclusion
    }, { required: true })
}

/**
 * Clears the absent state for a student.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function clearStudentAbsent(classId, studentId) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        states.isAbsent = false
    })
}

/**
 * Marks a student as late with the given milliseconds.
 * Clears isAbsent at the same time (late supersedes absent).
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {number} lateMs
 * @returns {Promise<void>}
 */
export async function setStudentLate(classId, studentId, lateMs) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        states.isAbsent = false
        states.lateMs = lateMs
    }, { required: true })
}

/**
 * Clears the late state for a student (e.g. on undo).
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function clearStudentLate(classId, studentId) {
    await _updateStudentActiveStates(classId, studentId, (states) => {
        states.lateMs = null
    })
}

/**
 * Upserts students from a CSV roster into the target class.
 *
 * Rules (CLAUDE.md §6):
 *  - studentId is always the key — never generate a substitute
 *  - Insert: adds student with null seat and default activeStates
 *  - Update: refreshes firstName / lastName, preserves seat and activeStates
 *  - Cross-class conflicts are handled by the caller (composable layer)
 *    before this function is invoked; do not duplicate that logic here
 *
 * @param {string} classId
 * @param {Array<{ studentId: string, firstName: string, lastName: string }>} studentsArray
 * @returns {Promise<{ inserted: number, updated: number }>}
 */
export async function importRoster(classId, studentsArray) {
    const db = await getDB()
    const cls = await db.get('classes', classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)

    let inserted = 0
    let updated = 0
    const defaultGrade = resolveSingleElementaryGrade(cls)
    const defaultCourseCode = resolveSingleSecondaryCourseCode(cls)

    for (const row of studentsArray) {
        const { studentId, firstName, lastName, parentContacts, studentEmail, custody, livingWith, birthDate, rfidTag, gradeLevel, grade, courseCode } = row
        const cleanFirst = (firstName || '').replace(/[, \t\r\n"']/g, '').trim()
        const cleanLast  = (lastName || '').replace(/[, \t\r\n"']/g, '').trim()
        const cleanId    = (studentId || '').toString().trim()

        // Guard against phantom / nameless / separator rows
        if (!cleanFirst && !cleanLast) {
            console.warn('[classService:importRoster] Skipping row with no student name:', row)
            continue
        }
        if (!cleanId) {
            console.warn('[classService:importRoster] Skipping row with missing studentId:', row)
            continue
        }

        const rawG = (gradeLevel || grade || defaultGrade || '').toString().trim()
        const parsedG = rawG ? (rawG.toLowerCase().startsWith('grade') ? rawG : `Grade ${parseInt(rawG, 10) || rawG}`) : ''

        if (cls.students[cleanId]) {
            // Already enrolled — NEVER overwrite teacher-customized names, emails, phones, notes, or details.
            // Only unarchive if previously archived so student is restored to active roster.
            cls.students[cleanId].archived = false
            updated++
        } else {
            // Insert with defaults
            cls.students[cleanId] = {
                firstName,
                lastName,
                gradeLevel: parsedG,
                courseCode: courseCode || defaultCourseCode || '',
                parentContacts: parentContacts || [],
                studentEmail: studentEmail || '',
                custody: custody || '',
                livingWith: livingWith || '',
                birthDate: birthDate || '',
                seat: null,
                generalNote: '',
                rfidTag: rfidTag || '',
                activeStates: { isOut: false, outTime: null, isAbsent: false, lateMs: null },
                flags: { IEPAcommodations: false, ELL: false, medicalAlert: false, behaviorPlan: false },
                flagNotes: { IEP: '', ELL: '', medical: '', behavior: '' },
                excludeFromAnalytics: false,
            }
            inserted++
        }
    }

    syncClassSections(cls)

    const plain = JSON.parse(JSON.stringify(cls))
    await db.put('classes', plain)
    hasUnsyncedChanges.value = true
    return { inserted, updated }
}

/**
 * Updates a student's general note.
 * Called by StudentProfileModal on textarea blur.
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {string} note
 * @returns {Promise<void>}
 */
/**
 * Performs an atomic, transactional update of a subset of student fields.
 * This is the "surgical" alternative to saveClass() for student-level edits.
 * 
 * @param {string} classId
 * @param {string} studentId
 * @param {Object} updates Map of student fields to update (e.g. { lastName: 'NewName' })
 * @returns {Promise<void>}
 */
export async function patchStudent(classId, studentId, updates) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    
    if (!cls) throw new Error(`Class not found: ${classId}`)
    if (!cls.students[studentId]) throw new Error(`Student not found: ${studentId} in ${classId}`)

    // Shallow merge sanitized updates into the student record
    const safeUpdates = JSON.parse(JSON.stringify(updates))
    Object.assign(cls.students[studentId], safeUpdates)
    syncClassSections(cls)
    
    try {
        await store.put(cls)
    } catch {
        await store.put(JSON.parse(JSON.stringify(cls)))
    }
    await tx.done

    hasUnsyncedChanges.value = true
}

/**
 * Updates a student's general note.
 * Called by StudentProfileModal on textarea blur.
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {string} note
 * @returns {Promise<void>}
 */
export async function updateStudentNote(classId, studentId, note) {
    await patchStudent(classId, studentId, { generalNote: note })
}

/**
 * Updates a student's IEP / accommodation flag.
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {boolean} hasIEP
 * @param {string} [iepType]
 * @returns {Promise<void>}
 */
export async function updateStudentIEP(classId, studentId, hasIEP, iepType) {
    const patch = { hasIEP: Boolean(hasIEP) }
    if (iepType !== undefined) {
        patch.iepType = iepType
    }
    await patchStudent(classId, studentId, patch)
}

/**
 * Updates a student's full accommodations profile (IEP toggle + modified subject grades).
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {Object} accommodations
 * @returns {Promise<void>}
 */
export async function updateStudentAccommodations(classId, studentId, accommodations) {
    const accObj = accommodations || { hasIEP: false, modifiedSubjectGrades: {} }
    const patch = { 
        hasIEP: Boolean(accObj.hasIEP),
        accommodations: accObj
    }
    if (accObj.iepType !== undefined) {
        patch.iepType = accObj.iepType
    }
    await patchStudent(classId, studentId, patch)
}

/**
 * Updates a student's parent/guardian contacts.
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {Array} parentContacts
 * @returns {Promise<void>}
 */
export async function updateStudentParentContacts(classId, studentId, parentContacts) {
    await patchStudent(classId, studentId, { parentContacts: parentContacts || [] })
}

/**
 * Updates a student's intake survey / getting to know you info.
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {Object} intakeSurvey
 * @returns {Promise<void>}
 */
export async function updateStudentIntakeSurvey(classId, studentId, intakeSurvey) {
    const prefName = (intakeSurvey?.preferredName || '').trim()
    const pronouns = (intakeSurvey?.pronouns || '').trim()

    const cleanSurvey = {
        ...(intakeSurvey || {}),
        preferredName: prefName,
        pronouns: pronouns
    }

    const updates = { 
        intakeSurvey: cleanSurvey,
        preferredName: prefName,
        pronouns: pronouns
    }
    await patchStudent(classId, studentId, updates)
}

/**
 * Batch updates multiple students with their intake survey responses.
 *
 * @param {string} classId
 * @param {Array<{ studentId: string, surveyData: Object }>} surveyRecords
 * @returns {Promise<Object>} The updated class object
 */
export async function importStudentSurveys(classId, surveyRecords) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)

    for (const rec of surveyRecords) {
        const { studentId, surveyData } = rec
        if (cls.students && cls.students[studentId]) {
            const st = cls.students[studentId]
            st.intakeSurvey = { ...(st.intakeSurvey || {}), ...(surveyData || {}) }
            if (surveyData?.preferredName && surveyData.preferredName.trim()) {
                st.preferredName = surveyData.preferredName.trim()
            }
            if (surveyData?.pronouns && surveyData.pronouns.trim()) {
                st.pronouns = surveyData.pronouns.trim()
            }
        }
    }

    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
    return plain
}


/**
 * Soft-deletes a class by setting archived = true.
 * The record is kept in IDB; it is simply hidden from normal views.
 *
 * @param {string} classId
 * @returns {Promise<void>}
 */
export async function archiveClass(classId) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)
    
    cls.archived = true
    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Restores an archived class (clears the archived flag).
 *
 * @param {string} classId
 * @returns {Promise<void>}
 */
export async function restoreClass(classId) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)
    
    cls.archived = false
    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
}

export async function deleteClass(classId) {
    if (!classId || typeof classId !== 'string' || !classId.trim()) {
        throw new Error('Cannot delete class: invalid or missing classId')
    }
    const db = await getDB()
    const cls = await db.get('classes', classId)
    if (!cls) return

    // Create safety snapshot before destructive class deletion
    await createSafetySnapshot(`Before deleting class "${cls.name || classId}"`)
    
    // 1. Identify all child records that belong to this class
    const [assessments, grades, events, learningSkills] = await Promise.all([
        db.getAllFromIndex('assessments', 'by_classId', classId),
        db.getAllFromIndex('grades', 'by_classId', classId),
        db.getAllFromIndex('events', 'by_classId', classId),
        db.getAllFromIndex('learning_skills', 'by_classId', classId).catch(() => [])
    ])

    // 2. Perform deep delete in a single atomic transaction
    const storesToLock = ['classes', 'assessments', 'grades', 'events']
    if (db.objectStoreNames.contains('learning_skills')) {
        storesToLock.push('learning_skills')
    }
    const tx = db.transaction(storesToLock, 'readwrite')
    
    // Delete Grades
    const gradeStore = tx.objectStore('grades')
    for (const g of grades) {
        if (g?.gradeId != null) {
            await gradeStore.delete(g.gradeId)
        }
    }
    
    // Delete Assessments
    const assessmentStore = tx.objectStore('assessments')
    for (const a of assessments) {
        if (a?.assessmentId != null) {
            await assessmentStore.delete(a.assessmentId)
        }
    }
    
    // Delete Events
    const eventStore = tx.objectStore('events')
    for (const e of events) {
        if (e?.eventId != null) {
            await eventStore.delete(e.eventId)
        }
    }

    // Delete Learning Skills (if store exists)
    if (storesToLock.includes('learning_skills') && Array.isArray(learningSkills)) {
        const lsStore = tx.objectStore('learning_skills')
        for (const ls of learningSkills) {
            if (ls?.id != null) {
                await lsStore.delete(ls.id)
            }
        }
    }
    
    // Finally, delete the class record itself
    await tx.objectStore('classes').delete(classId)

    await tx.done
    hasUnsyncedChanges.value = true
}
/**
 * Partially updates a class record.
 * 
 * @param {string} classId
 * @param {Object} updates Map of fields to update.
 * @returns {Promise<Object>} The updated class record.
 */
export async function patchClass(classId, updates) {
    if (!classId) return
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error('Class not found')
    
    // Clean nulls/undefined for safety
    const cleanUpdates = { ...updates }
    Object.keys(cleanUpdates).forEach(k => cleanUpdates[k] === undefined && delete cleanUpdates[k])
    
    Object.assign(cls, cleanUpdates)
    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
    return plain
}

export const updateClass = patchClass

/**
 * Toggles a student's analytics exclusion status.
 * Step 5: Persistence for excludeFromAnalytics.
 * 
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<boolean>} The new exclusion state.
 */
export async function toggleStudentAnalyticsExclusion(classId, studentId) {
    const db = await getDB()
    const cls = await db.get('classes', classId)
    const st = cls?.students[studentId]
    if (!st) throw new Error('Student not found')
    
    const newState = !st.excludeFromAnalytics
    await patchStudent(classId, studentId, { excludeFromAnalytics: newState })
    return newState
}

/**
 * Permanently wipes all application data from all object stores.
 * DANGER: This action is irreversible.
 * 
 * @returns {Promise<void>}
 */
export async function clearAllData() {
    // Create safety snapshot before complete database reset
    await createSafetySnapshot('Before complete database wipe')

    const db = await getDB()
    const stores = ['settings', 'classes', 'events', 'assessments', 'grades']
    if (db.objectStoreNames.contains('student_photos')) {
        stores.push('student_photos')
    }
    const tx = db.transaction(stores, 'readwrite')
    
    for (const storeName of stores) {
        await tx.objectStore(storeName).clear()
    }
    
    // Seed default settings so the app isn't in a broken state after reload
    const settings = {
        schemaVersion: CURRENT_SCHEMA,
        gridSize: { rows: 6, cols: 6 },
        currentYear: getCurrentSchoolYear(),
        currentSemester: getCurrentSemester(),
        behaviorCodes: {
            w: { icon: 'DoorOpen', label: 'Out of Class', category: 'neutral', type: 'toggle', requiresNote: false, isTopLevel: true, order: 0, enabled: true },
            a: { icon: 'UserX', label: 'Absent', category: 'attendance', type: 'attendance', requiresNote: false, isTopLevel: true, order: 1, enabled: true },
            l: { icon: 'Clock', label: 'Late', category: 'attendance', type: 'attendance', requiresNote: false, isTopLevel: true, order: 2, enabled: true },
            note: { icon: 'NotebookPen', label: 'Note', category: 'note', type: 'standard', requiresNote: true, isTopLevel: true, order: 3, enabled: true },
            pc: { icon: 'Phone', label: 'Parent', category: 'communication', type: 'standard', requiresNote: true, isTopLevel: true, order: 4, enabled: true },
            ac: { icon: 'GraduationCap', label: 'Assessment', category: 'assessment', type: 'standard', requiresNote: true, isTopLevel: true, order: 5, enabled: true },
            m: { icon: 'Smartphone', label: 'On Device', category: 'redirect', type: 'standard', requiresNote: false, isTopLevel: true, order: 6, enabled: true },
        },
        thresholds: {
            washroomTripsPerWeek: 4,
            deviceIncidentsPerWeek: 3
        },
        gradeBuckets: [
            { label: 'R', min: 0, max: 49, color: '#ff3b30' },
            { label: 'L1', min: 50, max: 59, color: '#ff9500' },
            { label: 'L2', min: 60, max: 69, color: '#ffcc00' },
            { label: 'L3', min: 70, max: 79, color: '#30b0c7' },
            { label: 'L4', min: 80, max: 100, color: '#34c759' }
        ],
        capGradesAt100: true,
        backupDirHandle: null,
        backupFileHandle: null,
        teacherName: '',
        teacherTitle: '',
        schoolName: '',
        teacherEmail: '',
        includeWorkingHoursStatement: false,
        gradebookTemplates: [],
        gradebookMilestones: [],
        academicTerms: [],
        periodStartTimes: {
            '1': '08:00', '2': '09:20', '3': '11:40', '4': '13:00'
        }
    }
    await tx.objectStore('settings').put(settings, 'singleton')
    
    await tx.done
    hasUnsyncedChanges.value = false
}
/**
 * Soft-archives a student within a class.
 * Sets archived = true and clears their seat (they leave the grid).
 * All event/grade data is preserved.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function archiveStudent(classId, studentId) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)
    if (!cls.students[studentId]) throw new Error(`Student not found: ${studentId}`)

    cls.students[studentId].archived = true
    cls.students[studentId].seat = null // remove from seating grid
    syncClassSections(cls)
    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Restores a previously archived student back to the active roster.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function unarchiveStudent(classId, studentId) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    const cls = await store.get(classId)
    if (!cls) throw new Error(`Class not found: ${classId}`)
    if (!cls.students[studentId]) throw new Error(`Student not found: ${studentId}`)

    cls.students[studentId].archived = false
    syncClassSections(cls)
    const plain = JSON.parse(JSON.stringify(cls))
    await store.put(plain)
    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Queries the count of dependent records (grades, events, learning skills)
 * for a student within a specific class before permanent deletion.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<{ eventCount: number, gradeCount: number, learningSkillCount: number }>}
 */
export async function getStudentClassDataCounts(classId, studentId) {
    if (!classId || !studentId) {
        return { eventCount: 0, gradeCount: 0, learningSkillCount: 0 }
    }
    const db = await getDB()
    const [events, grades, learningSkills] = await Promise.all([
        db.getAllFromIndex('events', 'by_classId_studentId', [classId, studentId]).catch(() => []),
        db.getAllFromIndex('grades', 'by_classId_studentId', [classId, studentId]).catch(() => []),
        db.getAllFromIndex('learning_skills', 'by_student_class', [studentId, classId]).catch(() => [])
    ])
    return {
        eventCount: events.length,
        gradeCount: grades.length,
        learningSkillCount: Array.isArray(learningSkills) ? learningSkills.length : 0
    }
}

/**
 * Count the assessments, grades and events stored for a class, to show the
 * teacher what a permanent class deletion will remove.
 *
 * @param {string} classId
 * @returns {Promise<{ assessmentCount: number, gradeCount: number, eventCount: number }>}
 */
export async function getClassDataCounts(classId) {
    const db = await getDB()
    const [assessmentCount, gradeCount, eventCount] = await Promise.all([
        db.countFromIndex('assessments', 'by_classId', classId).catch(() => 0),
        db.countFromIndex('grades', 'by_classId', classId).catch(() => 0),
        db.countFromIndex('events', 'by_classId', classId).catch(() => 0)
    ])
    return { assessmentCount, gradeCount, eventCount }
}

/**
 * Permanently deletes a student and ALL of their historical data (events, grades,
 * learning skills) strictly scoped to a specific class.
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<void>}
 */
export async function permanentlyDeleteStudent(classId, studentId) {
    if (!classId || !studentId) {
        throw new Error('Cannot delete student: missing classId or studentId')
    }
    const db = await getDB()

    // 1. Find all events, grades, and learning skills scoped to this specific class + student
    const [events, grades, learningSkills] = await Promise.all([
        db.getAllFromIndex('events', 'by_classId_studentId', [classId, studentId]),
        db.getAllFromIndex('grades', 'by_classId_studentId', [classId, studentId]),
        db.getAllFromIndex('learning_skills', 'by_student_class', [studentId, classId]).catch(() => [])
    ])

    // 2. Atomic transaction across all affected stores
    const storesToLock = ['classes', 'events', 'grades']
    if (db.objectStoreNames.contains('learning_skills')) {
        storesToLock.push('learning_skills')
    }
    const tx = db.transaction(storesToLock, 'readwrite')

    // Delete events for this student in this class only
    const eventStore = tx.objectStore('events')
    for (const e of events) {
        if (e?.eventId != null) {
            await eventStore.delete(e.eventId)
        }
    }

    // Delete grades for this student in this class only
    const gradeStore = tx.objectStore('grades')
    for (const g of grades) {
        if (g?.gradeId != null) {
            await gradeStore.delete(g.gradeId)
        }
    }

    // Delete learning skills for this student in this class only (if store exists)
    if (storesToLock.includes('learning_skills') && Array.isArray(learningSkills)) {
        const lsStore = tx.objectStore('learning_skills')
        for (const ls of learningSkills) {
            if (ls?.id != null) {
                await lsStore.delete(ls.id)
            }
        }
    }

    // Remove the student from the class roster
    const classStore = tx.objectStore('classes')
    const cls = await classStore.get(classId)
    if (cls?.students?.[studentId]) {
        delete cls.students[studentId]
        syncClassSections(cls)
        const plain = JSON.parse(JSON.stringify(cls))
        await classStore.put(plain)
    }

    await tx.done
    hasUnsyncedChanges.value = true
}

/**
 * Bulk imports multiple classes and their rosters in a single database transaction.
 * This ensures that either every class in the import is created/updated, or none are.
 * 
 * @param {Array<Object>} groups Array of { name, year, semester, periodNumber, periodStartTime, students: [{studentId, ...}] }
 * @returns {Promise<{ created: number, updated: number, studentsInserted: number, studentsUpdated: number }>}
 */
export async function bulkImportClasses(groups) {
    const db = await getDB()
    const tx = db.transaction('classes', 'readwrite')
    const store = tx.objectStore('classes')
    
    let created = 0
    let updated = 0
    let studentsInserted = 0
    let studentsUpdated = 0

    // To prevent duplicate IDs during a single bulk import when multiple classes are created fast
    const now = Date.now()
    let idCounter = 0

    for (const group of groups) {
        // Find existing class by year/sem/period/term
        const all = await store.getAll()
        let cls = all.find(c => classMatchesGroup(c, group))

        const isSplit = group.isSplitClass || (group.courseSections && group.courseSections.length > 1)
        const coursePill = isSplit && group.courseSections ? group.courseSections.join('/') : (group.courseCode || '')

        if (!cls) {
            const classId = `class_${now}_${idCounter++}`
            cls = {
                classId,
                name: group.name,
                courseCode: coursePill,
                year: group.year,
                semester: group.semester,
                term: group.term || null,
                periodNumber: group.periodNumber,
                periodStartTime: group.periodStartTime || '08:00',
                classType: group.classType || 'secondary',
                isSplitClass: isSplit,
                courseSections: group.courseSections || [],
                gridSize: { rows: 6, cols: 6 },
                gradebookUnits: [],
                gradebookCategories: [
                    { categoryId: crypto.randomUUID(), name: 'Assessments', weight: 60 },
                    { categoryId: crypto.randomUUID(), name: 'Activities', weight: 10 },
                    { categoryId: crypto.randomUUID(), name: 'Culminating', weight: 15 },
                    { categoryId: crypto.randomUUID(), name: 'Final Exam', weight: 15 }
                ],
                students: {}
            }
            created++
        } else {
            if (group.classType) cls.classType = group.classType
            if (group.term && !cls.term) cls.term = group.term
            if (coursePill) cls.courseCode = coursePill
            if (isSplit) {
                cls.isSplitClass = true
                cls.courseSections = group.courseSections || []
            }
            updated++
        }

        // Process students for this class
        for (const row of group.students) {
            const { studentId, firstName, lastName, parentContacts, studentEmail, custody, livingWith, birthDate, rfidTag, gradeLevel, grade, courseCode } = row
            const cleanFirst = (firstName || '').replace(/[, \t\r\n"']/g, '').trim()
            const cleanLast  = (lastName || '').replace(/[, \t\r\n"']/g, '').trim()
            const cleanId    = (studentId || '').toString().trim()

            // Guard against phantom / nameless / separator rows
            if (!cleanFirst && !cleanLast) {
                console.warn('[classService:bulkImportClasses] Skipping row with no student name:', row)
                continue
            }
            if (!cleanId) {
                console.warn('[classService:bulkImportClasses] Skipping row with missing studentId:', row)
                continue
            }

            const rawG = (gradeLevel || grade || '').toString().trim()
            const parsedG = rawG ? (rawG.toLowerCase().startsWith('grade') ? rawG : `Grade ${parseInt(rawG, 10) || rawG}`) : ''

            if (cls.students[cleanId]) {
                // Already enrolled — NEVER overwrite teacher-customized names, emails, phones, notes, or details.
                // Only unarchive if previously archived so student is restored to active roster.
                cls.students[cleanId].archived = false
                studentsUpdated++
            } else {
                cls.students[cleanId] = {
                    firstName,
                    lastName,
                    gradeLevel: parsedG,
                    courseCode: courseCode || '',
                    parentContacts: parentContacts || [],
                    studentEmail: studentEmail || '',
                    custody: custody || '',
                    livingWith: livingWith || '',
                    birthDate: birthDate || '',
                    rfidTag: rfidTag || '',
                    seat: null,
                    generalNote: '',
                    activeStates: { isOut: false, outTime: null, isAbsent: false, lateMs: null },
                    flags: { IEPAcommodations: false, ELL: false, medicalAlert: false, behaviorPlan: false },
                    flagNotes: { IEP: '', ELL: '', medical: '', behavior: '' },
                    excludeFromAnalytics: false,
                }
                studentsInserted++
            }
        }

        syncClassSections(cls)

        const plain = JSON.parse(JSON.stringify(cls))
        await store.put(plain)
    }

    await tx.done
    hasUnsyncedChanges.value = true
    
    return { created, updated, studentsInserted, studentsUpdated }
}
