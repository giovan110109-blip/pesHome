const pets = '/api/pets/auth'
const plugins = '/api/admin/pet-game-plugins'
const ACTIVE = import.meta.env.VITE_PET_GAME_PLUGINS_ADMIN === '1'

export { ACTIVE }

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(path, { method = 'GET', token, body, signal, type = 'application/json' } = {}) {
  if (!ACTIVE) throw new ApiError(404, '小游戏后台未启用')
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (body !== undefined) headers['Content-Type'] = type
  const res = await fetch(path, {
    method, headers, signal, mode: 'same-origin', credentials: 'omit', cache: 'no-store', redirect: 'error',
    body: body === undefined || type !== 'application/json' ? body : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || data?.success !== true) throw new ApiError(res.ok ? data?.code ?? 0 : res.status, '桌宠服务请求未完成')
  return data.data
}

export const loginPet = (username, password, signal) => request(pets + '/login', { method: 'POST', body: { username, password }, signal })
export const sessionPet = (token, signal) => request(pets + '/session', { token, signal })
export const logoutPet = (token, signal) => request(pets + '/logout', { method: 'POST', token, signal })

const part = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) throw new ApiError(400, '标识或版本无效')
  return encodeURIComponent(value)
}
const versionPath = ({ id, version }) => plugins + '/' + part(id) + '/' + part(version)
export const versions = (token, signal) => request(plugins + '/versions', { token, signal })
export const importPlugin = (file, token, signal) => request(plugins + '/imports', { method: 'POST', body: file, type: 'application/zip', token, signal })
export const startPreview = (version, token, signal) => request(versionPath(version) + '/preview', { method: 'POST', body: {}, token, signal })
export const previewRoom = (version, id, token, signal) => request(versionPath(version) + '/preview/' + part(id), { token, signal })
export const previewAction = (version, id, action, token, signal) => request(versionPath(version) + '/preview/' + part(id) + '/actions', { method: 'POST', body: action, token, signal })
export const publishPlugin = (version, token, signal) => request(versionPath(version) + '/publish', { method: 'POST', body: {}, token, signal })
export const unpublishPlugin = ({ id }, token, signal) => request(plugins + '/' + part(id) + '/unpublish', { method: 'POST', body: {}, token, signal })
