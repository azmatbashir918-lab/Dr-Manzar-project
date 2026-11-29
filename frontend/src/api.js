let csrfToken = '';
export const setCsrf = value => { csrfToken = value || ''; };
export async function api(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch('/api/v1' + path, { method, credentials: 'include', cache:'no-store', signal,
      headers: { ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(!['GET', 'HEAD'].includes(method) && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch (error) { if (error.name === 'AbortError') throw error; throw new Error('Cannot reach the server. Please try again shortly.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if(import.meta.env?.VITE_DEPLOYMENT_MODE!=='public-staging'&&data?.error?.code==='TEST_ACCESS_REQUIRED'&&response.headers.get('X-Testing-Access')==='required'){
      window.location.assign('/api/v1/testing-access');
      const error=new Error('Tester access required');error.status=401;error.code='TEST_ACCESS_REQUIRED';throw error;
    }
    if(response.status===401&&!/^\/auth\/(login|logout|admin\/login|mfa\/verify|mfa\/setup)(\?|$)/.test(path))window.dispatchEvent(new Event('manzar-session-expired'));
    const detail = data?.error?.issues?.map(i => `${i.path?.join('.') || 'Content'}: ${i.message}`).join(' · ');
    const error = new Error(detail || data?.error?.message || 'The server is temporarily unavailable.');
    error.status = response.status;
    error.code = data?.error?.code;
    error.lockedUntil = data?.error?.lockedUntil;
    throw error;
  }
  return data;
}
export function safeMedia(value) {
  if (!value) return '';
  if (/^\/api\/v1\/articles\/[a-f0-9-]{36}\/narration\/(en|ur)(\?preview=1)?$/.test(value)) return value;
  if (/^\/api\/v1\/media\/(covers|narration)\/[a-f0-9-]{36}\.(webp|mp3)$/.test(value)) return value;
  try { return new URL(value).protocol === 'https:' ? value : ''; } catch { return ''; }
}
