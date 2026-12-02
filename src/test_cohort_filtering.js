import assert from 'node:assert/strict'
import {
  getStudentCohortTag,
  getAssessmentCohortTag,
  filterRosterForAssessment,
  isStudentMatchingCohortFilter
} from './utils/gradeCalc.js'

console.log('=================================================================')
console.log('🧪 COHORT & ROSTER FILTERING CENTRALIZATION SUITE')
console.log('=================================================================')

// 1. Single-grade elementary class with an unset gradeLevel student (Lily Cyr scenario)
{
  const elemClass = { classType: 'elementary', activeSubjectId: 'sub_math' }
  const sloane = { studentId: '1', firstName: 'Sloane', lastName: 'Cyr', gradeLevel: 'Grade 8' }
  const lily = { studentId: '2', firstName: 'Lily', lastName: 'Cyr', gradeLevel: '' }
  const roster = [sloane, lily]
  const quiz = { assessmentId: 20, gradeLevel: 'Grade 8' }

  assert.equal(getStudentCohortTag(sloane, elemClass), 'Grade 8')
  assert.equal(getStudentCohortTag(lily, elemClass), '')
  assert.equal(getAssessmentCohortTag(quiz, elemClass), 'Grade 8')

  // Assessment roster MUST retain student with unset gradeLevel
  const filtered = filterRosterForAssessment(roster, elemClass, quiz, 'sub_math')
  assert.deepEqual(filtered.map(s => s.studentId), ['1', '2'])

  // Explicit split pill filter matches only tagged students, while 'all' matches everyone
  assert.equal(isStudentMatchingCohortFilter(lily, elemClass, 'all'), true)
  assert.equal(isStudentMatchingCohortFilter(lily, elemClass, 'Grade 8'), false)
  assert.equal(isStudentMatchingCohortFilter(sloane, elemClass, 'Grade 8'), true)
  console.log('✓ 1. Single-grade elementary with unset gradeLevel verified')
}

// 2. Split-grade 7/8 homeroom separation
{
  const splitClass = { classType: 'elementary', activeSubjectId: 'sub_math' }
  const gr7 = { studentId: 's7', gradeLevel: 'Grade 7' }
  const gr8 = { studentId: 's8', gradeLevel: 'Grade 8' }
  const roster = [gr7, gr8]

  const task7 = { assessmentId: 1, gradeLevel: 'Grade 7' }
  const task8 = { assessmentId: 2, gradeLevel: 'Grade 8' }
  const taskAll = { assessmentId: 3, gradeLevel: 'all' }

  assert.deepEqual(filterRosterForAssessment(roster, splitClass, task7).map(s => s.studentId), ['s7'])
  assert.deepEqual(filterRosterForAssessment(roster, splitClass, task8).map(s => s.studentId), ['s8'])
  assert.deepEqual(filterRosterForAssessment(roster, splitClass, taskAll).map(s => s.studentId), ['s7', 's8'])

  assert.equal(isStudentMatchingCohortFilter(gr7, splitClass, 'Grade 7'), true)
  assert.equal(isStudentMatchingCohortFilter(gr7, splitClass, 'Grade 8'), false)
  console.log('✓ 2. Split-grade 7/8 homeroom separation verified')
}

// 3. Grade 8 homeroom with a Grade 6 Math IEP student
{
  const homeroom = { classType: 'elementary', activeSubjectId: 'sub_math' }
  const iepStudent = {
    studentId: 'iep1',
    gradeLevel: 'Grade 8',
    accommodations: { modifiedSubjectGrades: { sub_math: 'Grade 6' } }
  }
  const regularStudent = { studentId: 'reg1', gradeLevel: 'Grade 8' }
  const roster = [iepStudent, regularStudent]

  // In Math: IEP student is Grade 6, regular student is Grade 8
  assert.equal(getStudentCohortTag(iepStudent, homeroom, 'sub_math'), 'Grade 6')
  assert.equal(getStudentCohortTag(iepStudent, homeroom, 'sub_sci'), 'Grade 8')

  const mathGr6Task = { assessmentId: 10, gradeLevel: 'Grade 6' }
  const mathGr8Task = { assessmentId: 11, gradeLevel: 'Grade 8' }
  const sciGr8Task = { assessmentId: 12, gradeLevel: 'Grade 8' }

  assert.deepEqual(filterRosterForAssessment(roster, homeroom, mathGr6Task, 'sub_math').map(s => s.studentId), ['iep1'])
  assert.deepEqual(filterRosterForAssessment(roster, homeroom, mathGr8Task, 'sub_math').map(s => s.studentId), ['reg1'])
  assert.deepEqual(filterRosterForAssessment(roster, homeroom, sciGr8Task, 'sub_sci').map(s => s.studentId), ['iep1', 'reg1'])

  assert.equal(isStudentMatchingCohortFilter(iepStudent, homeroom, 'Grade 6 (IEP)', 'sub_math'), true)
  assert.equal(isStudentMatchingCohortFilter(regularStudent, homeroom, 'Grade 6 (IEP)', 'sub_math'), false)
  assert.equal(isStudentMatchingCohortFilter(iepStudent, homeroom, 'Grade 6', 'sub_math'), true)
  console.log('✓ 3. Elementary per-subject IEP modified grade verified')
}

// 4. Split secondary & single-course secondary with unset courseCode
{
  const secClass = { classType: 'secondary' }
  const sph3u = { studentId: 'p3', courseCode: 'SPH3U', gradeLevel: 'Grade 11' }
  const sph4u = { studentId: 'p4', courseCode: 'SPH4U', gradeLevel: 'Grade 12' }
  const unset = { studentId: 'u1', courseCode: '', gradeLevel: '' }
  const roster = [sph3u, sph4u, unset]

  const quiz3u = { assessmentId: 30, targetCourseCode: 'SPH3U' }
  const quiz4u = { assessmentId: 31, targetCourseCode: 'SPH4U' }

  assert.equal(getAssessmentCohortTag(quiz3u, secClass), 'SPH3U')
  assert.deepEqual(filterRosterForAssessment(roster, secClass, quiz3u).map(s => s.studentId), ['p3', 'u1'])
  assert.deepEqual(filterRosterForAssessment(roster, secClass, quiz4u).map(s => s.studentId), ['p4', 'u1'])

  assert.equal(isStudentMatchingCohortFilter(sph3u, secClass, 'SPH3U'), true)
  assert.equal(isStudentMatchingCohortFilter(sph4u, secClass, 'SPH3U'), false)
  assert.equal(isStudentMatchingCohortFilter(unset, secClass, 'SPH3U'), false)
  console.log('✓ 4. Secondary split & unset courseCode behavior verified')
}

console.log('🎉 ALL COHORT & ROSTER FILTERING TESTS PASSED!')
