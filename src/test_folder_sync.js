import assert from 'node:assert'
import {
  SyncTimeoutError,
  withTimeout,
  classifySyncError,
  buildSyncHealthFromError,
  readPersistedUnsynced,
  writePersistedUnsynced,
  probeBackupHandleHealth,
  scanDirectoryBackups,
  writeHandleWithRetry,
  executeBackupHandleWrite,
  UNSYNCED_STORAGE_KEY
} from './utils/folderSyncUtils.js'

const TEST_TIMEOUTS = {
  QUERY_PERMISSION_MS: 40,
  PROBE_DIRECTORY_MS: 40,
  REQUEST_PERMISSION_MS: 40,
  FILE_OP_MS: 40,
  LIST_BACKUPS_MS: 60,
  PRUNE_MS: 60
}

function neverResolves() {
  return new Promise(() => {})
}

function makeNamedError(name, message) {
  const err = new Error(message || name)
  err.name = name
  return err
}

function makeMockDirHandle({
  permission = 'granted',
  entries = [],
  hangQueryPermission = false,
  hangValuesNext = false,
  valuesError = null,
  onReturn = null,
  filesByName = null
} = {}) {
  const writtenFiles = filesByName || new Map()
  return {
    writtenFiles,
    async queryPermission() {
      if (hangQueryPermission) return neverResolves()
      return permission
    },
    async requestPermission() {
      return permission
    },
    async getFileHandle(name, { create = false } = {}) {
      if (!create && !writtenFiles.has(name)) {
        throw makeNamedError('NotFoundError', `File not found: ${name}`)
      }
      return {
        name,
        async createWritable() {
          let buffer = ''
          return {
            async write(chunk) {
              buffer += chunk
            },
            async close() {
              writtenFiles.set(name, buffer)
            },
            async abort() {}
          }
        },
        async getFile() {
          const content = writtenFiles.get(name) ?? ''
          return { size: content.length, lastModified: Date.now() }
        }
      }
    },
    async removeEntry(name) {
      writtenFiles.delete(name)
    },
    values() {
      if (valuesError) {
        throw valuesError
      }
      let idx = 0
      return {
        async next() {
          if (hangValuesNext) return neverResolves()
          if (idx < entries.length) {
            return { value: entries[idx++], done: false }
          }
          return { value: undefined, done: true }
        },
        async return() {
          if (onReturn) onReturn()
          return { value: undefined, done: true }
        }
      }
    }
  }
}

async function runTests() {
  console.log('=================================================================')
  console.log('🧪 FOLDER SYNC TIMEOUTS, PROBES & ERROR RECOVERY TESTS')
  console.log('=================================================================')

  let unhandledRejections = 0
  const rejectionHandler = () => {
    unhandledRejections++
  }
  process.on('unhandledRejection', rejectionHandler)

  try {
    // 1. withTimeout
    console.log('\nTest Group 1: withTimeout resolution, timeout & unhandled rejection safety')
    const fast = await withTimeout(Promise.resolve('ok'), 50, 'fastOp')
    assert.strictEqual(fast, 'ok', 'Fast promise resolves normally')

    await assert.rejects(
      () => withTimeout(neverResolves(), 20, 'hangingOp'),
      (err) => err instanceof SyncTimeoutError && err.code === 'SYNC_TIMEOUT' && err.operation === 'hangingOp',
      'Hanging promise rejects with SyncTimeoutError'
    )

    const lateReject = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('late boom')), 35)
    })
    await assert.rejects(
      () => withTimeout(lateReject, 15, 'lateRejectOp'),
      SyncTimeoutError,
      'Times out before late rejection'
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.strictEqual(unhandledRejections, 0, 'Late rejection after timeout must not emit unhandledRejection')
    console.log('  ✓ withTimeout handles resolution, timeouts, and late rejections cleanly')

    // 2. probeBackupHandleHealth
    console.log('\nTest Group 2: probeBackupHandleHealth states')
    const unlinked = await probeBackupHandleHealth({}, TEST_TIMEOUTS)
    assert.strictEqual(unlinked.status, 'unlinked')

    const invalidDir = await probeBackupHandleHealth({ dirHandle: {} }, TEST_TIMEOUTS)
    assert.strictEqual(invalidDir.status, 'broken')
    assert.strictEqual(invalidDir.reason, 'invalid-handle')

    const invalidFile = await probeBackupHandleHealth({ fileHandle: {} }, TEST_TIMEOUTS)
    assert.strictEqual(invalidFile.status, 'broken')
    assert.strictEqual(invalidFile.reason, 'invalid-handle')

    const promptDir = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ permission: 'prompt' }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(promptDir.status, 'needs-permission')

    const deniedDir = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ permission: 'denied' }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(deniedDir.status, 'broken')
    assert.strictEqual(deniedDir.reason, 'permission-denied')

    let emptyClosed = false
    const healthyEmptyDir = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ entries: [], onReturn: () => { emptyClosed = true } }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(healthyEmptyDir.status, 'healthy')
    assert.strictEqual(emptyClosed, true, 'Empty directory probe closes iterator cleanly')

    let nonEmptyClosed = false
    const healthyPopulatedDir = await probeBackupHandleHealth(
      {
        dirHandle: makeMockDirHandle({
          entries: [{ kind: 'file', name: 'auto_1.json' }],
          onReturn: () => { nonEmptyClosed = true }
        })
      },
      TEST_TIMEOUTS
    )
    assert.strictEqual(healthyPopulatedDir.status, 'healthy')
    assert.strictEqual(nonEmptyClosed, true, 'Populated directory probe closes iterator cleanly')

    const healthyFile = await probeBackupHandleHealth(
      {
        fileHandle: {
          async queryPermission() { return 'granted' },
          async createWritable() {},
          async getFile() { return { size: 10 } }
        }
      },
      TEST_TIMEOUTS
    )
    assert.strictEqual(healthyFile.status, 'healthy')

    const hungPerm = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ hangQueryPermission: true }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(hungPerm.status, 'stalled')
    assert.strictEqual(hungPerm.reason, 'timeout')

    const hungValues = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ hangValuesNext: true }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(hungValues.status, 'stalled')
    assert.strictEqual(hungValues.reason, 'timeout')

    const missingDir = await probeBackupHandleHealth(
      { dirHandle: makeMockDirHandle({ valuesError: makeNamedError('NotFoundError', 'Folder missing') }) },
      TEST_TIMEOUTS
    )
    assert.strictEqual(missingDir.status, 'broken')
    assert.strictEqual(missingDir.reason, 'not-found')
    console.log('  ✓ probeBackupHandleHealth accurately detects healthy, prompt, denied, stalled, invalid, and missing handles')

    // 3. scanDirectoryBackups
    console.log('\nTest Group 3: scanDirectoryBackups sorting, permission, hang & error states')
    const validDir = makeMockDirHandle({
      entries: [
        { kind: 'file', name: 'notes.txt', async getFile() { return { size: 5, lastModified: 9999 } } },
        { kind: 'file', name: 'auto_old.json', async getFile() { return { size: 100, lastModified: 1000 } } },
        { kind: 'file', name: 'daily_2026-11-22.json', async getFile() { return { size: 200, lastModified: 3000 } } },
        { kind: 'file', name: 'classroom-tracker-live-backup.json', async getFile() { return { size: 150, lastModified: 2000 } } }
      ]
    })
    const validScan = await scanDirectoryBackups(validDir, TEST_TIMEOUTS)
    assert.strictEqual(validScan.status, 'ok')
    assert.strictEqual(validScan.errorMessage, null)
    assert.deepStrictEqual(
      validScan.backups.map((b) => [b.name, b.type]),
      [
        ['daily_2026-11-22.json', 'daily'],
        ['classroom-tracker-live-backup.json', 'legacy'],
        ['auto_old.json', 'auto']
      ]
    )

    const promptScan = await scanDirectoryBackups(makeMockDirHandle({ permission: 'prompt' }), TEST_TIMEOUTS)
    assert.strictEqual(promptScan.status, 'needs-permission')
    assert.ok(promptScan.errorMessage)

    const hangIterScan = await scanDirectoryBackups(makeMockDirHandle({ hangValuesNext: true }), TEST_TIMEOUTS)
    assert.strictEqual(hangIterScan.status, 'stalled')
    assert.ok(hangIterScan.errorMessage.includes('timed out'))

    const hangFileScan = await scanDirectoryBackups(
      makeMockDirHandle({
        entries: [{ kind: 'file', name: 'auto_stub.json', getFile: neverResolves }]
      }),
      TEST_TIMEOUTS
    )
    assert.strictEqual(hangFileScan.status, 'stalled')
    assert.ok(hangFileScan.errorMessage.includes('timed out'))

    const notFoundScan = await scanDirectoryBackups(
      makeMockDirHandle({ valuesError: makeNamedError('NotFoundError', 'Moved') }),
      TEST_TIMEOUTS
    )
    assert.strictEqual(notFoundScan.status, 'error')
    assert.ok(notFoundScan.errorMessage.includes('could not be found'))
    console.log('  ✓ scanDirectoryBackups handles sorting, filtering, permission prompts, stalls, and missing folders')

    // 4. writeHandleWithRetry
    console.log('\nTest Group 4: writeHandleWithRetry retries & fast-abort rules')
    let transientAttempts = 0
    const transientHandle = {
      async createWritable() {
        transientAttempts++
        if (transientAttempts === 1) {
          throw new Error('EBUSY: OneDrive transient lock')
        }
        return {
          async write() {},
          async close() {},
          async abort() {}
        }
      }
    }
    const okWrite = await writeHandleWithRetry(transientHandle, '{"ok":true}', {
      maxAttempts: 3,
      fileOpMs: 40,
      retryDelayBaseMs: 5
    })
    assert.strictEqual(okWrite, true)
    assert.strictEqual(transientAttempts, 2, 'Transient lock retries once and succeeds')

    let timeoutAttempts = 0
    const hangingWriteHandle = {
      createWritable() {
        timeoutAttempts++
        return neverResolves()
      }
    }
    await assert.rejects(
      () => writeHandleWithRetry(hangingWriteHandle, '{}', { maxAttempts: 3, fileOpMs: 25, retryDelayBaseMs: 5 }),
      SyncTimeoutError
    )
    assert.strictEqual(timeoutAttempts, 1, 'SyncTimeoutError aborts immediately after 1 attempt')

    let deniedAttempts = 0
    const deniedWriteHandle = {
      async createWritable() {
        deniedAttempts++
        throw makeNamedError('NotAllowedError', 'User denied')
      }
    }
    await assert.rejects(
      () => writeHandleWithRetry(deniedWriteHandle, '{}', { maxAttempts: 3, fileOpMs: 25, retryDelayBaseMs: 5 }),
      (err) => classifySyncError(err) === 'permission-denied'
    )
    assert.strictEqual(deniedAttempts, 1, 'NotAllowedError aborts immediately after 1 attempt')
    console.log('  ✓ writeHandleWithRetry retries transient locks and aborts immediately on timeouts/permissions')

    // 5. executeBackupHandleWrite allowPrompt behavior
    console.log('\nTest Group 5: executeBackupHandleWrite prompt & write flow')
    let payloadRequested = false
    let requestPrompted = false
    const promptOnlyDir = {
      ...makeMockDirHandle({ permission: 'prompt' }),
      async requestPermission() {
        requestPrompted = true
        return 'granted'
      }
    }
    const autoSyncPromptResult = await executeBackupHandleWrite({
      dirHandle: promptOnlyDir,
      allowPrompt: false,
      getPayloadJson: async () => {
        payloadRequested = true
        return '{}'
      },
      timeouts: TEST_TIMEOUTS
    })
    assert.strictEqual(autoSyncPromptResult.ok, false)
    assert.strictEqual(autoSyncPromptResult.health.status, 'needs-permission')
    assert.strictEqual(requestPrompted, false, 'allowPrompt: false does not call requestPermission')
    assert.strictEqual(payloadRequested, false, 'Does not serialize payload when permission is missing')

    const writableDir = makeMockDirHandle({ permission: 'granted' })
    const writeRes = await executeBackupHandleWrite({
      dirHandle: writableDir,
      allowPrompt: true,
      getPayloadJson: async () => '{"classes":[]}',
      now: new Date('2026-11-23T14:00:00.000Z'),
      timeouts: TEST_TIMEOUTS
    })
    assert.strictEqual(writeRes.ok, true)
    assert.strictEqual(writeRes.health.status, 'healthy')
    assert.ok(writableDir.writtenFiles.has('auto_2026-11-23T14-00-00-000Z.json'))
    assert.ok(writableDir.writtenFiles.has('daily_2026-11-23.json'))
    console.log('  ✓ executeBackupHandleWrite respects allowPrompt and writes auto + daily snapshots')

    // 6. Persisted unsynced state helpers
    console.log('\nTest Group 6: readPersistedUnsynced & writePersistedUnsynced')
    const memStore = new Map()
    const mockStorage = {
      getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => memStore.set(k, String(v)),
      removeItem: (k) => memStore.delete(k)
    }
    assert.strictEqual(readPersistedUnsynced(mockStorage), false)
    assert.strictEqual(writePersistedUnsynced(true, mockStorage), true)
    assert.strictEqual(memStore.get(UNSYNCED_STORAGE_KEY), '1')
    assert.strictEqual(readPersistedUnsynced(mockStorage), true)
    assert.strictEqual(writePersistedUnsynced(false, mockStorage), true)
    assert.strictEqual(readPersistedUnsynced(mockStorage), false)

    assert.strictEqual(readPersistedUnsynced(null), false)
    assert.strictEqual(writePersistedUnsynced(true, null), false)

    const throwingStorage = {
      getItem() { throw new Error('SecurityError') },
      setItem() { throw new Error('QuotaExceededError') },
      removeItem() { throw new Error('SecurityError') }
    }
    assert.strictEqual(readPersistedUnsynced(throwingStorage), false)
    assert.strictEqual(writePersistedUnsynced(true, throwingStorage), false)
    assert.strictEqual(writePersistedUnsynced(false, throwingStorage), false)

    const builtTimeoutHealth = buildSyncHealthFromError(new SyncTimeoutError('op', 5000))
    assert.strictEqual(builtTimeoutHealth.status, 'stalled')
    console.log('  ✓ Persisted unsynced tracking and error classification verified')

    console.log('\n=================================================================')
    console.log('🎉 ALL FOLDER SYNC TESTS PASSED (100%)!')
    console.log('=================================================================\n')
  } finally {
    process.removeListener('unhandledRejection', rejectionHandler)
  }
}

runTests().catch((err) => {
  console.error('❌ Test failure:', err)
  process.exit(1)
})
