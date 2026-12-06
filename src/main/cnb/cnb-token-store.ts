import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { join } from 'node:path'
import { app } from 'electron'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'

const MEMORY_TOKENS = new Map<string, string>()

// P0: lazy path — app.getPath must not be called before app.ready
function getTokenFilePath(): string {
  return join(app.getPath('userData'), 'cnb', 'token.encrypted')
}

// P0: write mutex — serialize concurrent writes so races don't corrupt the file
let writeInFlight: Promise<void> = Promise.resolve()

// P2: read dedup — coalesce concurrent in-flight reads to one disk op
let readInFlight: Promise<CnbTokenReadResult> | null = null

export type CnbTokenReadResult =
  | { status: 'found'; token: string }
  | { status: 'missing' }
  | { status: 'decrypt-failed'; error: string }

export async function readCnbToken(): Promise<CnbTokenReadResult> {
  const cached = MEMORY_TOKENS.get('cnb-default')
  if (cached) {
    return { status: 'found', token: cached }
  }
  if (readInFlight) {
    return readInFlight
  }
  readInFlight = _doRead().finally(() => {
    readInFlight = null
  })
  return readInFlight
}

async function _doRead(): Promise<CnbTokenReadResult> {
  const filePath = getTokenFilePath()
  try {
    const cipher = await readFile(filePath)
    // P1: empty buffer means file was written incorrectly
    if (!cipher || cipher.length === 0) {
      return { status: 'decrypt-failed', error: 'token file is empty' }
    }
    let token: string | undefined | null
    try {
      token = getSecretStore().decryptString(cipher)
    } catch (decryptErr) {
      // P2: decryptString can throw on malformed cipher
      return { status: 'decrypt-failed', error: (decryptErr as Error).message }
    }
    // P1: decryptString may return undefined or empty string
    if (token === undefined || token === null || token === '') {
      return { status: 'decrypt-failed', error: 'decryption returned empty value' }
    }
    MEMORY_TOKENS.set('cnb-default', token)
    return { status: 'found', token }
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    if (e.code === 'ENOENT') {
      return { status: 'missing' }
    }
    // P1: EACCES, EIO, ENOTDIR → descriptive error, not status: 'missing'
    return { status: 'decrypt-failed', error: `${e.code ?? 'IO_ERROR'}: ${e.message}` }
  }
}

export async function writeCnbToken(token: string): Promise<void> {
  // P0: guard against writing an empty token
  if (!token || !token.trim()) {
    throw new Error('token must not be empty')
  }
  const work = writeInFlight.then(async () => {
    const filePath = getTokenFilePath()
    // P2: encryptString can throw; propagate to caller via `work`
    const cipher = getSecretStore().encryptString(token)
    await mkdir(join(filePath, '..'), { recursive: true, mode: 0o700 })
    await writeFile(filePath, cipher, { mode: 0o600 })
    MEMORY_TOKENS.set('cnb-default', token)
  })
  // keep writeInFlight alive (resolved) even on failure so future writes are not blocked
  writeInFlight = work.catch(() => {})
  return work
}

export async function clearCnbToken(): Promise<void> {
  MEMORY_TOKENS.delete('cnb-default')
  const filePath = getTokenFilePath()
  // P1: rm({ force: true }) already suppresses ENOENT; removing the catch-all
  //     that previously swallowed EACCES and EIO as well
  await rm(filePath, { force: true })
}
