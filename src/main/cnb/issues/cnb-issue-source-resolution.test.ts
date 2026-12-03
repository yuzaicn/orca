import { describe, expect, it } from 'vitest'
import {
  normalizeCnbHost,
  parseCnbRemoteRepoPath,
  resolveCnbRemoteHost
} from './cnb-issue-source-resolution'

describe('parseCnbRemoteRepoPath', () => {
  it('parses scp-style ssh remotes', () => {
    expect(parseCnbRemoteRepoPath('git@cnb.cool:group/repo.git')).toBe('group/repo')
  })

  it('parses https remotes and strips .git', () => {
    expect(parseCnbRemoteRepoPath('https://cnb.cool/group/repo.git')).toBe('group/repo')
  })

  it('parses ssh:// remotes with a port', () => {
    expect(parseCnbRemoteRepoPath('ssh://git@cnb.example.com:2222/group/repo.git')).toBe(
      'group/repo'
    )
  })

  it('keeps nested namespaces', () => {
    expect(parseCnbRemoteRepoPath('https://cnb.cool/group/sub/repo.git')).toBe('group/sub/repo')
  })

  it('parses a bare project path', () => {
    expect(parseCnbRemoteRepoPath('group/repo')).toBe('group/repo')
  })

  it('accepts a trailing slash', () => {
    expect(parseCnbRemoteRepoPath('https://cnb.cool/group/repo/')).toBe('group/repo')
  })

  it('rejects empty input', () => {
    expect(parseCnbRemoteRepoPath('')).toBeNull()
    expect(parseCnbRemoteRepoPath('   ')).toBeNull()
  })

  it('rejects a path without a namespace', () => {
    expect(parseCnbRemoteRepoPath('https://cnb.cool/repo.git')).toBeNull()
    expect(parseCnbRemoteRepoPath('repo')).toBeNull()
  })

  it('rejects path traversal segments', () => {
    expect(parseCnbRemoteRepoPath('../../etc/passwd')).toBeNull()
    expect(parseCnbRemoteRepoPath('group/../repo')).toBeNull()
    expect(parseCnbRemoteRepoPath('group/./repo')).toBeNull()
  })

  it('rejects segments containing whitespace or backslashes', () => {
    expect(parseCnbRemoteRepoPath('group/re po')).toBeNull()
    expect(parseCnbRemoteRepoPath('group\\repo')).toBeNull()
  })

  it('rejects non-URL garbage', () => {
    expect(parseCnbRemoteRepoPath('https://')).toBeNull()
  })
})

describe('resolveCnbRemoteHost', () => {
  it('reads the host from scp-style ssh remotes', () => {
    expect(resolveCnbRemoteHost('git@cnb.cool:group/repo.git')).toBe('cnb.cool')
  })

  it('reads the host and port from https remotes', () => {
    expect(resolveCnbRemoteHost('https://cnb.example.com:8443/group/repo.git')).toBe(
      'cnb.example.com:8443'
    )
  })

  it('returns undefined for input without a host', () => {
    expect(resolveCnbRemoteHost('not a url')).toBeUndefined()
  })
})

describe('normalizeCnbHost', () => {
  it('accepts a bare host', () => {
    expect(normalizeCnbHost('cnb.example.com')).toBe('cnb.example.com')
  })

  it('normalizes a URL with scheme, path and mixed case', () => {
    expect(normalizeCnbHost('HTTPS://CNB.COOL/api/')).toBe('cnb.cool')
  })

  it('returns undefined for blank or invalid input', () => {
    expect(normalizeCnbHost(undefined)).toBeUndefined()
    expect(normalizeCnbHost('  ')).toBeUndefined()
    expect(normalizeCnbHost('not a host')).toBeUndefined()
  })
})
