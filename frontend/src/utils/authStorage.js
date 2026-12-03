const isTechnicianPath = () => {
  try {
    const path = window.location.pathname.toLowerCase();
    return /^\/tecnico(\/|$)/.test(path);
  } catch {
    return false;
  }
};

export function getAuthStorageKeys() {
  if (isTechnicianPath()) {
    return {
      tokenKey: 'jwt_token_tecnico',
      userKey: 'jwt_user_tecnico',
    };
  }
  return {
    tokenKey: 'jwt_token',
    userKey: 'jwt_user',
  };
}

export function getAuthToken() {
  try {
    const { tokenKey } = getAuthStorageKeys();
    return localStorage.getItem(tokenKey) || null;
  } catch {
    return null;
  }
}

export function getAuthUser() {
  try {
    const { userKey } = getAuthStorageKeys();
    const saved = localStorage.getItem(userKey);
    return saved && saved !== 'undefined' ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  try {
    const { tokenKey, userKey } = getAuthStorageKeys();
    if (token) {
      localStorage.setItem(tokenKey, token);
    } else {
      localStorage.removeItem(tokenKey);
    }
    if (user) {
      localStorage.setItem(userKey, JSON.stringify(user));
    } else {
      localStorage.removeItem(userKey);
    }
  } catch (e) {
    console.error('Error al guardar credenciales:', e);
  }
}

export function clearAuthSession() {
  try {
    const { tokenKey, userKey } = getAuthStorageKeys();
    localStorage.removeItem(tokenKey);
    localStorage.removeItem(userKey);
  } catch (e) {
    console.error('Error al remover credenciales:', e);
  }
}
