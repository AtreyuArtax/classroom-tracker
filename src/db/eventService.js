/**
 * src/db/eventService.js
 *
 * Public API for the `events` object store.
 *
 * CLAUDE.md §4 — exact function signatures required:
 *   logEvent(eventObj)                        → returns eventId
 *   deleteEvent(eventId)                      → used by undo
 *   getEventsByStudent(studentId, dateRange)
 *   getEventsByClass(classId, dateRange)
 *   getEventsByPeriod(periodNumber, dateRange)
 *   getAllEvents(dateRange)
 *   exportAllData()                           → full backup object
 *   importAllData(backupObj)                  → validates + writes all stores
 *
 * CLAUDE.md §8 — Event Write Procedure (followed inside logEvent):
 *   1. Fetch class record → get periodNumber
 *   2. Fetch behavior code → get category
 *   3. Compute dayOfWeek from new Date()
 *   4. Write event with all fields populated
 *   5. Return the auto-generated eventId
 *
 * Uses indexes for all queries — never full table scans (CLAUDE.md §12).
 */

import { getDB } from './index.js'
import { getClass } from './classService.js'
import { getSettings } from './settingsService.js'
import { migrateData, CURRENT_SCHEMA } from './migrations.js'
import { ref, watch } from 'vue'
import { formatLocalDate } from '../utils/dates.js'
import {
    SYNC_TIMEOUTS,
    SyncTimeoutError,
    buildSyncHealthFromError,
    readPersistedUnsynced,
    writePersistedUnsynced,
    probeBackupHandleHealth,
    scanDirectoryBackups,
    executeBackupHandleWrite
} from '../utils/folderSyncUtils.js'

export const hasUnsyncedChanges = ref(readPersistedUnsynced())
watch(hasUnsyncedChanges, (dirty) => writePersistedUnsynced(dirty), { flush: 'sync' })

export const syncHealth = ref({
    status: 'unknown', // 'unknown' | 'unlinked' | 'healthy' | 'needs-permission' | 'stalled' | 'broken'
    reason: null,
    message: '',
    updatedAt: null
})

let _activeSyncPromise = null

function setSyncHealth(next) {
    syncHealth.value = {
        status: next?.status || 'unknown',
        reason: next?.reason ?? null,
        message: next?.message || '',
        updatedAt: new Date().toISOString()
    }
    return syncHealth.value
}

export function resetSyncHealth(status = 'unlinked') {
    return setSyncHealth({ status, reason: null, message: '' })
}

// ─── duration normalization & date ranges (extracted to src/utils/timeUtils.js)
export { toMinutes, getDateRangeForPeriod, getDateRangeForClassPeriod } from '../utils/timeUtils.js'


// ─── helpers ──────────────────────────────────────────────────────────────────

/**
 * Filter an array of events by an optional date range.
 * dateRange = { from: string|null, to: string|null } — ISO date strings (YYYY-MM-DD)
 *
 * @param {Array<Object>} events
 * @param {{ from?: string, to?: string }} dateRange
 * @returns {Array<Object>}
 */
function _applyDateRange(events, dateRange = {}) {
    const { from, to } = dateRange
    return events.filter(evt => {
        if (!evt.timestamp) return true
        const localDate = formatLocalDate(evt.timestamp)
        if (from) {
            const fromDate = from.includes('T') ? formatLocalDate(from) : from
            if (localDate < fromDate) return false
        }
        if (to) {
            const toDate = to.includes('T') ? formatLocalDate(to) : to
            if (localDate > toDate) return false
        }
        return true
    })
}

// ─── public API ───────────────────────────────────────────────────────────────

/**
 * Logs a behavioral event to IndexedDB.
 * Uses a single transaction to ensure consistency between class lookup and event write.
 */
export async function logEvent(eventObj) {
    const db = await getDB()
    
    // We start a transaction across both stores
    const tx = db.transaction(['classes', 'events', 'settings'], 'readwrite')
    
    // Step 1 — Fetch class record for periodNumber
    const cls = await tx.objectStore('classes').get(eventObj.classId)
    if (!cls) throw new Error(`Class not found: ${eventObj.classId}`)

    // Step 2 — Fetch behavior code for category
    const settings = await tx.objectStore('settings').get('singleton')
    const behaviorCode = settings?.behaviorCodes[eventObj.code]
    if (!behaviorCode) throw new Error(`Unknown behavior code: ${eventObj.code}`)

    // Step 3 — Compute dayOfWeek
    const now = eventObj._overrideTimestamp ? new Date(eventObj._overrideTimestamp) : new Date()
    const dayOfWeek = now.getDay()       // 0=Sun … 6=Sat
    const timestamp = eventObj._overrideTimestamp || (now.toISOString().slice(0, 19) + 'Z') // "YYYY-MM-DDTHH:MM:SSZ"

    // Step 4 — Build the complete event record
    const record = {
        studentId: eventObj.studentId,
        classId: eventObj.classId,
        periodNumber: cls.periodNumber,      // copied from class
        dayOfWeek,
        timestamp,
        code: eventObj.code,
        category: behaviorCode.category, // copied from behavior code
        duration: eventObj.duration ?? null,
        note: eventObj.note ?? null,
        testDay: eventObj.testDay ?? false,
        // Assessment fields
        acType: eventObj.acType ?? null,
        acContext: eventObj.acContext ?? null,
        acOutcome: eventObj.acOutcome ?? null,
        unitId: eventObj.unitId ?? null,
        expectationId: eventObj.expectationId ?? null,
        nextSteps: eventObj.nextSteps ?? null,
    }
    if (eventObj.supersededAbsent !== undefined) {
        record.supersededAbsent = eventObj.supersededAbsent
    }

    // Step 5 — Write
    const eventId = await tx.objectStore('events').add(record)
    await tx.done

    hasUnsyncedChanges.value = true
    return eventId
}

/**
 * Deletes a single event by its auto-generated eventId.
 * Used by the undo system (useUndo.js).
 *
 * @param {number} eventId
 * @returns {Promise<void>}
 */
export async function deleteEvent(eventId) {
    if (eventId == null || (typeof eventId !== 'number' && typeof eventId !== 'string')) {
        console.warn('deleteEvent aborted: missing or invalid eventId', eventId)
        return
    }
    const db = await getDB()
    await db.delete('events', eventId)
    hasUnsyncedChanges.value = true
}

/**
 * Updates an existing event with partial data.
 */
export async function updateEvent(eventId, updates = {}) {
    if (eventId == null) return
    const db = await getDB()
    const tx = db.transaction('events', 'readwrite')
    const store = tx.objectStore('events')
    const event = await store.get(eventId)
    
    if (!event) throw new Error(`Event not found: ${eventId}`)

    Object.assign(event, updates)
    const plain = JSON.parse(JSON.stringify(event))
    await store.put(plain)
    await tx.done

    hasUnsyncedChanges.value = true
}

/**
 * Returns all events for a student, optionally filtered by date.
 * Uses the `by_studentId` index (no full scan).
 *
 * @param {string} studentId
 * @param {{ from?: string, to?: string }} [dateRange]
 * @returns {Promise<Array<Object>>}
 */
export async function getEventsByStudent(studentId, options = {}) {
    const db = await getDB()
    const events = await db.getAllFromIndex('events', 'by_studentId', studentId)
    
    let filtered = _applyDateRange(events, options)
    
    if (options.code) {
        filtered = filtered.filter(e => e.code === options.code)
    }
    
    return filtered
}

/**
 * Returns all events for a class, optionally filtered by date.
 * Uses the `by_classId` index.
 *
 * @param {string} classId
 * @param {{ from?: string, to?: string }} [dateRange]
 * @returns {Promise<Array<Object>>}
 */
export async function getEventsByClass(classId, dateRange = {}) {
    const db = await getDB()
    const events = await db.getAllFromIndex('events', 'by_classId', classId)
    return _applyDateRange(events, dateRange)
}

/**
 * Returns all events for a period, optionally filtered by dayOfWeek and date.
 * Uses the `by_periodNumber` index.
 *
 * @param {number} periodNumber
 * @param {{ from?: string, to?: string, dayOfWeek?: number }} [dateRange]
 * @returns {Promise<Array<Object>>}
 */
export async function getEventsByPeriod(periodNumber, dateRange = {}) {
    const db = await getDB()
    const events = await db.getAllFromIndex('events', 'by_periodNumber', periodNumber)
    const date = _applyDateRange(events, dateRange)
    if (dateRange.dayOfWeek != null) {
        return date.filter(evt => evt.dayOfWeek === dateRange.dayOfWeek)
    }
    return date
}

/**
 * Returns all events across all classes and students.
 * Uses a full cursor on the `by_timestamp` index (sorted).
 *
 * @param {{ from?: string, to?: string }} [dateRange]
 * @returns {Promise<Array<Object>>}
 */
export async function getAllEvents(dateRange = {}) {
    const db = await getDB()
    const events = await db.getAllFromIndex('events', 'by_timestamp')
    return _applyDateRange(events, dateRange)
}

/**
 * Converts a Base64 data URL string into a native Blob synchronously without yielding to the event loop.
 * Essential for IndexedDB operations so that transactions do not auto-commit/deactivate during async yields.
 *
 * @param {string} dataUrl
 * @returns {Blob|null}
 */
export function dataUrlToBlob(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null
    const commaIdx = dataUrl.indexOf(',')
    if (commaIdx === -1) return null

    const header = dataUrl.slice(0, commaIdx)
    const base64 = dataUrl.slice(commaIdx + 1)
    const mimeMatch = header.match(/:(.*?);/)
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'

    try {
        const binaryString = atob(base64)
        const len = binaryString.length
        const bytes = new Uint8Array(len)
        for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i)
        }
        return new Blob([bytes], { type: mime })
    } catch (err) {
        console.warn('Failed to parse data URL to blob:', err)
        return null
    }
}

/**
 * Returns all records across all object stores as a single JSON-serializable object.
 * Schema adheres to CLAUDE.md §13 (Backup schema).
 *
 * @returns {Promise<Object>}
 */
export async function exportAllData() {
    const db = await getDB()

    const [settings, classes, events, assessments, grades, learningSkills, duties] = await Promise.all([
        db.get('settings', 'singleton'),
        db.getAll('classes'),
        db.getAllFromIndex('events', 'by_timestamp'),
        db.getAll('assessments'),
        db.getAll('grades'),
        db.getAll('learning_skills').catch(() => []),
        db.getAll('duties').catch(() => [])
    ])

    let photos = []
    try {
        const photoRecords = await db.getAll('student_photos')
        if (photoRecords && photoRecords.length > 0) {
            photos = await Promise.all(photoRecords.map(async r => {
                let dataUrl = null
                if (r.blob instanceof Blob) {
                    dataUrl = await new Promise(resolve => {
                        const reader = new FileReader()
                        reader.onloadend = () => resolve(reader.result)
                        reader.onerror = () => resolve(null)
                        reader.readAsDataURL(r.blob)
                    })
                } else if (typeof r.blob === 'string' && r.blob.startsWith('data:')) {
                    dataUrl = r.blob
                } else if (typeof r.dataUrl === 'string') {
                    dataUrl = r.dataUrl
                }
                return {
                    studentId: r.studentId,
                    dataUrl,
                    updatedAt: r.updatedAt
                }
            }))
            photos = photos.filter(p => p.dataUrl)
        }
    } catch (e) {
        console.warn('Could not export photos:', e)
    }

    return {
        schemaVersion: settings?.schemaVersion || 1,
        exportedAt: new Date().toISOString(),
        settings,
        classes,
        events,
        assessments,
        grades,
        learning_skills: learningSkills || [],
        duties: duties || [],
        photos
    }
}

/**
 * Migrates any legacy snapshots stored in localStorage into IndexedDB,
 * then cleans up the localStorage key to free browser quota.
 */
async function migrateLegacyLocalStorageSnapshots(db) {
    if (typeof localStorage === 'undefined') return
    try {
        const raw = localStorage.getItem('ct_safety_snapshots')
        if (raw) {
            const list = JSON.parse(raw)
            if (Array.isArray(list) && list.length > 0 && db.objectStoreNames.contains('safety_snapshots')) {
                const tx = db.transaction('safety_snapshots', 'readwrite')
                for (const item of list) {
                    if (item && item.id) {
                        await tx.store.put(item)
                    }
                }
                await tx.done
            }
            localStorage.removeItem('ct_safety_snapshots')
        }
    } catch {
        try { localStorage.removeItem('ct_safety_snapshots') } catch {}
    }
}

/**
 * Creates an emergency recovery snapshot in IndexedDB before destructive actions.
 * Keeps the most recent 5 snapshots.
 */
export async function createSafetySnapshot(triggerReason = 'Manual snapshot') {
    try {
        const data = await exportAllData()
        const safeData = { ...data }
        delete safeData.photos // Exclude heavy photos to keep snapshot storage lightweight
        const snapshot = {
            id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toISOString(),
            triggerReason,
            classCount: data.classes?.length || 0,
            eventCount: data.events?.length || 0,
            assessmentCount: data.assessments?.length || 0,
            gradeCount: data.grades?.length || 0,
            data: safeData
        }

        const db = await getDB()
        if (!db.objectStoreNames.contains('safety_snapshots')) {
            return null
        }

        await migrateLegacyLocalStorageSnapshots(db)
        await db.put('safety_snapshots', snapshot)

        // Prune to retain only the 5 most recent snapshots
        const allSnapshots = await db.getAllFromIndex('safety_snapshots', 'by_timestamp')
        if (allSnapshots.length > 5) {
            allSnapshots.sort((a, b) => (a.timestamp > b.timestamp ? 1 : -1))
            const excess = allSnapshots.slice(0, allSnapshots.length - 5)
            const tx = db.transaction('safety_snapshots', 'readwrite')
            for (const item of excess) {
                await tx.store.delete(item.id)
            }
            await tx.done
        }

        return snapshot
    } catch (err) {
        console.warn('Could not write emergency safety snapshot to IndexedDB:', err)
        return null
    }
}

/**
 * Returns all emergency recovery snapshots currently stored in IndexedDB.
 */
export async function getSafetySnapshots() {
    try {
        const db = await getDB()
        if (!db.objectStoreNames.contains('safety_snapshots')) {
            return []
        }
        await migrateLegacyLocalStorageSnapshots(db)
        const snapshots = await db.getAllFromIndex('safety_snapshots', 'by_timestamp')
        return snapshots.sort((a, b) => (b.timestamp > a.timestamp ? 1 : -1))
    } catch (err) {
        console.warn('Could not retrieve safety snapshots from IndexedDB:', err)
        return []
    }
}

/**
 * Restores all data from a chosen safety snapshot.
 */
export async function restoreSafetySnapshot(snapshotId) {
    const db = await getDB()
    const found = await db.get('safety_snapshots', snapshotId)
    if (!found || !found.data) throw new Error('Safety snapshot not found.')
    return await importAllData(found.data)
}

/**
 * Removes a safety snapshot from IndexedDB.
 */
export async function deleteSafetySnapshot(snapshotId) {
    try {
        const db = await getDB()
        await db.delete('safety_snapshots', snapshotId)
        return true
    } catch {
        return false
    }
}

/**
 * Probes the currently linked backup handle to verify permissions and responsiveness.
 * Updates and returns the reactive `syncHealth` object.
 *
 * @returns {Promise<{ status: string, reason: string|null, message: string, updatedAt: string|null }>}
 */
export async function checkSyncHealth() {
    try {
        const db = await getDB()
        const settings = await db.get('settings', 'singleton')
        const result = await probeBackupHandleHealth({
            dirHandle: settings?.backupDirHandle || null,
            fileHandle: settings?.backupFileHandle || null
        })
        return setSyncHealth(result)
    } catch (err) {
        console.warn('Could not check sync health:', err)
        return setSyncHealth(buildSyncHealthFromError(err, 'probe'))
    }
}

/**
 * Uses the File System Access API to write rolling backup JSON snapshots into a linked directory.
 * Falls back to single file handle if only legacy file link exists.
 * Concurrent calls share the active sync promise so auto-sync and manual clicks cannot race.
 * Returns the ISO timestamp string if successful, false if permission/handle fails or times out.
 *
 * @param {{ allowPrompt?: boolean }} [options]
 * @returns {Promise<string|boolean>}
 */
export function quickSyncBackup(options = {}) {
    if (_activeSyncPromise) {
        return _activeSyncPromise
    }
    _activeSyncPromise = _performQuickSync(options).finally(() => {
        _activeSyncPromise = null
    })
    return _activeSyncPromise
}

async function _performQuickSync({ allowPrompt = true } = {}) {
    if (typeof window === 'undefined' || (!window.showDirectoryPicker && !window.showSaveFilePicker)) {
        return false
    }

    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    if (!settings) {
        resetSyncHealth('unlinked')
        return false
    }

    const dirHandle = settings.backupDirHandle || null
    const fileHandle = settings.backupFileHandle || null
    if (!dirHandle && !fileHandle) {
        resetSyncHealth('unlinked')
        return false
    }

    const result = await executeBackupHandleWrite({
        dirHandle,
        fileHandle,
        allowPrompt,
        getPayloadJson: async () => JSON.stringify(await exportAllData(), null, 2)
    })

    if (!result.ok) {
        if (result.clearDirHandle || result.clearFileHandle) {
            console.warn('Backup handle is invalid or stale. Clearing from settings.')
            const freshSettings = await db.get('settings', 'singleton')
            if (freshSettings) {
                if (result.clearDirHandle) delete freshSettings.backupDirHandle
                if (result.clearFileHandle) delete freshSettings.backupFileHandle
                await db.put('settings', freshSettings, 'singleton')
            }
        }
        setSyncHealth(result.health)
        return false
    }

    // Persist the sync timestamp so page reloads know we're up to date
    const freshSettings = await db.get('settings', 'singleton')
    if (freshSettings) {
        freshSettings.lastSyncedAt = result.nowISO
        await db.put('settings', freshSettings, 'singleton')
    }

    hasUnsyncedChanges.value = false
    setSyncHealth(result.health)
    return result.nowISO
}

/**
 * Inspects the linked backup directory and returns both detected backups and scan status.
 *
 * @returns {Promise<{ backups: Array<Object>, status: string, errorMessage: string|null }>}
 */
export async function listDirectoryBackupsWithStatus() {
    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    const dirHandle = settings?.backupDirHandle
    const result = await scanDirectoryBackups(dirHandle)

    if (result.status === 'stalled') {
        setSyncHealth(buildSyncHealthFromError(new SyncTimeoutError('scanDirectoryBackups', SYNC_TIMEOUTS.LIST_BACKUPS_MS), 'scan'))
    } else if (result.status === 'needs-permission') {
        setSyncHealth({
            status: 'needs-permission',
            reason: 'permission-prompt',
            message: 'Folder backup permission needs confirmation to resume automatic saves.'
        })
    } else if (result.status === 'error') {
        setSyncHealth({
            status: 'broken',
            reason: 'scan-error',
            message:
                result.errorMessage ||
                'Local folder backup failed — your recent changes are only saved in this browser. Re-select your sync folder.'
        })
    }

    return result
}

/**
 * Inspects the linked backup directory and returns a sorted list of all detected backups.
 *
 * @returns {Promise<Array<{ name: string, type: 'auto'|'daily'|'legacy', size: number, lastModified: number, lastModifiedISO: string }>>}
 */
export async function listDirectoryBackups() {
    const { backups } = await listDirectoryBackupsWithStatus()
    return backups
}

/**
 * Loads and restores a backup JSON file directly from the linked directory.
 *
 * @param {string} fileName
 * @returns {Promise<{ classCount: number, eventCount: number }>}
 */
export async function restoreDirectoryBackup(fileName) {
    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    const dirHandle = settings?.backupDirHandle
    if (!dirHandle) throw new Error('No backup directory is linked.')

    const fileHandle = await dirHandle.getFileHandle(fileName, { create: false })
    const file = await fileHandle.getFile()
    const text = await file.text()
    const data = JSON.parse(text)
    return await importAllData(data)
}

/**
 * Reads and previews a backup JSON file directly from the linked directory without importing.
 *
 * @param {string} fileName
 * @returns {Promise<Object>}
 */
export async function previewDirectoryBackup(fileName) {
    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    const dirHandle = settings?.backupDirHandle
    if (!dirHandle) throw new Error('No backup directory is linked.')

    const fileHandle = await dirHandle.getFileHandle(fileName, { create: false })
    const file = await fileHandle.getFile()
    const text = await file.text()
    const data = JSON.parse(text)
    return data
}

/**
 * Restores all data from a backup object.
 * CLAUDE.md §13:
 *  - Validates schemaVersion before writing anything
 *  - Writes all stores in a single IDB transaction
 *  - On mismatch: throws, does not touch existing data
 *
 * @param {Object} backupObj
 * @returns {Promise<{ classCount: number, eventCount: number }>}
 */
export async function importAllData(backupObj) {
    if (!backupObj || typeof backupObj !== 'object') {
        throw new Error('Invalid backup: not an object.')
    }
    if (typeof backupObj.schemaVersion !== 'number') {
        throw new Error(
            `Invalid schema version: backup must have a numeric schemaVersion. Aborting \u2014 no data was changed.`
        )
    }

    // Latest version check
    if (backupObj.schemaVersion > CURRENT_SCHEMA) {
        throw new Error(
            `The backup file is from a newer version of the app (v${backupObj.schemaVersion}). Please update your app before importing.`
        )
    }

    // Auto-create safety snapshot of current data before overwriting
    await createSafetySnapshot('Before restoring backup file')

    // Apply migrations if legacy
    let data = backupObj
    if (data.schemaVersion < CURRENT_SCHEMA) {
        console.log(`Migrating backup from v${backupObj.schemaVersion || 1} to v${CURRENT_SCHEMA}...`)
        data = migrateData(data)
    }

    const { settings, classes = [], events = [], assessments = [], grades = [], learning_skills = [], duties = [], photos = [] } = data

    const db = await getDB()

    // Preserve current machine's backup handles — the ones in the backup
    // may be from a different machine and would be invalid here.
    const currentSettings = await db.get('settings', 'singleton')
    const existingDirHandle = currentSettings?.backupDirHandle ?? null
    const existingFileHandle = currentSettings?.backupFileHandle ?? null

    // Single transaction across all primary stores
    const stores = ['settings', 'classes', 'events', 'assessments', 'grades', 'learning_skills']
    if (db.objectStoreNames.contains('duties')) stores.push('duties')
    const tx = db.transaction(stores, 'readwrite')

    // Clear and rewrite settings
    await tx.objectStore('settings').clear()
    if (settings) {
        // Restore our machine's handles, not the ones from the backup
        const restoredSettings = { 
            ...settings, 
            backupDirHandle: existingDirHandle,
            backupFileHandle: existingFileHandle 
        }
        await tx.objectStore('settings').put(restoredSettings, 'singleton')
    }

    // Clear and rewrite classes
    await tx.objectStore('classes').clear()
    for (const cls of classes) {
        await tx.objectStore('classes').put(cls)
    }

    // Clear and rewrite events
    await tx.objectStore('events').clear()
    for (const evt of events) {
        await tx.objectStore('events').put(evt)
    }

    // Clear and rewrite assessments
    await tx.objectStore('assessments').clear()
    for (const ass of assessments) {
        await tx.objectStore('assessments').put(ass)
    }

    // Clear and rewrite grades
    await tx.objectStore('grades').clear()
    for (const g of grades) {
        await tx.objectStore('grades').put(g)
    }

    // Clear and rewrite learning_skills
    await tx.objectStore('learning_skills').clear()
    for (const ls of learning_skills) {
        await tx.objectStore('learning_skills').put(ls)
    }

    // Clear and rewrite duties
    if (db.objectStoreNames.contains('duties')) {
        await tx.objectStore('duties').clear()
        for (const d of duties) {
            await tx.objectStore('duties').put(d)
        }
    }

    await tx.done

    // Restore photos if present
    let photoCount = 0
    if (Array.isArray(photos) && photos.length > 0) {
        try {
            // 1. Convert all data URLs to Blobs BEFORE opening the transaction.
            // This prevents IDB from auto-committing during async microtask yields (TransactionInactiveError).
            const preparedPhotos = []
            for (const p of photos) {
                if (p.studentId && p.dataUrl) {
                    let blob = dataUrlToBlob(p.dataUrl)
                    if (!blob && typeof fetch === 'function') {
                        try {
                            const res = await fetch(p.dataUrl)
                            blob = await res.blob()
                        } catch (e) { /* ignore */ }
                    }
                    if (blob) {
                        preparedPhotos.push({
                            studentId: String(p.studentId),
                            blob,
                            updatedAt: p.updatedAt || new Date().toISOString()
                        })
                    }
                }
            }

            // 2. Write to IndexedDB within a single atomic transaction
            if (preparedPhotos.length > 0) {
                const photoTx = db.transaction('student_photos', 'readwrite')
                const photoStore = photoTx.objectStore('student_photos')
                await photoStore.clear()
                for (const item of preparedPhotos) {
                    await photoStore.put(item)
                }
                await photoTx.done
                photoCount = preparedPhotos.length
            }
        } catch (e) {
            console.warn('Could not restore photos:', e)
        }
    }

    hasUnsyncedChanges.value = false // We just loaded exact synced data

    // Clear the persisted timestamp so it doesn't show stale info after a restore
    const freshSettings = await db.get('settings', 'singleton')
    if (freshSettings) {
        freshSettings.lastSyncedAt = null
        await db.put('settings', freshSettings, 'singleton')
    }

    return { classCount: classes.length, eventCount: events.length, photoCount }
}
/**
 * Fetches a single event by its eventId.
 * @param {number|string} eventId
 * @returns {Promise<Object|null>}
 */
export async function getEventById(eventId) {
    if (eventId == null) return null
    const db = await getDB()
    const id = isNaN(Number(eventId)) ? eventId : Number(eventId)
    const record = await db.get('events', id)
    return record || null
}

/**
 * Counts how many past events are logged with a specific behavior code.
 * @param {string} codeKey
 * @returns {Promise<number>}
 */
export async function getEventCountForCode(codeKey) {
    if (!codeKey) return 0
    try {
        const db = await getDB()
        const allEvents = await db.getAll('events')
        return allEvents.filter(e => e.code === codeKey).length
    } catch (err) {
        console.warn('Failed to query event counts for code:', err)
        return 0
    }
}

/**
 * Returns the ISO timestamp of the last successful quick sync, or null.
 */
export async function getLastSyncedAt() {
    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    return settings?.lastSyncedAt ?? null
}

/**
 * Returns true if the backup directory handle in settings is a live, valid FileSystemHandle.
 * Used by UI components to determine if the "Folder Linked" status is truly active.
 */
export async function isSyncActive() {
    const db = await getDB()
    const settings = await db.get('settings', 'singleton')
    const dirHandle = settings?.backupDirHandle
    const fileHandle = settings?.backupFileHandle
    return !!(
        (dirHandle && typeof dirHandle.getFileHandle === 'function') ||
        (fileHandle && typeof fileHandle.createWritable === 'function')
    )
}

export async function detachEventsForDeletedExpectation(classId, expectationId) {
    const db = await getDB()
    const tx = db.transaction('events', 'readwrite')
    const store = tx.objectStore('events')
    const events = await store.index('by_classId').getAll(classId)
    
    let count = 0
    for (const e of events) {
        if (e.expectationId === expectationId) {
            e.expectationId = null
            e.unitId = null
            await store.put(e)
            count++
        }
    }
    await tx.done
    hasUnsyncedChanges.value = true
    return count
}

export async function renameEventsForExpectation(classId, oldExpIdOrCode, newCode) {
    if (!classId || !oldExpIdOrCode || !newCode) return 0
    const db = await getDB()
    const tx = db.transaction('events', 'readwrite')
    const store = tx.objectStore('events')
    const events = await store.index('by_classId').getAll(classId)
    
    let count = 0
    const oldNorm = String(oldExpIdOrCode).toLowerCase()
    for (const e of events) {
        if (e.expectationId && String(e.expectationId).toLowerCase() === oldNorm) {
            e.expectationId = newCode
            await store.put(e)
            count++
        }
    }
    await tx.done
    hasUnsyncedChanges.value = true
    return count
}

export async function detachEventsForDeletedUnit(classId, unitId) {
    const db = await getDB()
    const tx = db.transaction('events', 'readwrite')
    const store = tx.objectStore('events')
    const events = await store.index('by_classId').getAll(classId)
    
    let count = 0
    for (const e of events) {
        if (e.unitId === unitId) {
            e.expectationId = null
            e.unitId = null
            await store.put(e)
            count++
        }
    }
    await tx.done
    hasUnsyncedChanges.value = true
    return count
}
