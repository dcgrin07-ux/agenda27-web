import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js'

const firebaseConfig = {
  apiKey: 'AIzaSyCosNWargaIwRcBGO4d0SwvbaLT7D6pyos',
  authDomain: 'nexuspadre-822f3.firebaseapp.com',
  projectId: 'nexuspadre-822f3',
  appId: '1:987137098729:web:964f36425eb2943e7d0178',
}
const appId = window.NEXUS_CONFIG?.appId || 'agenda27'
const appName = window.NEXUS_CONFIG?.appName || 'agenda 2027'
const appVersion = window.NEXUS_CONFIG?.appVersion || '1.0.0'
const firebaseApp = initializeApp(firebaseConfig, 'agenda27-access')
const auth = getAuth(firebaseApp)
const db = getFirestore(firebaseApp)
const gate = document.getElementById('accessGate')
const form = document.getElementById('accessForm')
const emailInput = document.getElementById('accessEmail')
const passwordInput = document.getElementById('accessPassword')
const nameInput = document.getElementById('accessName')
const nameRow = document.getElementById('accessNameRow')
const submitButton = document.getElementById('accessSubmit')
const statusNode = document.getElementById('accessStatus')
const loadingNode = document.getElementById('accessLoading')
const registerToggle = document.getElementById('toggleRegister')
let registering = false
let registrationInProgress = false
let signInPending = false
let checkingAccess = false
let grantUnsubscribe = null
let deviceUnsubscribe = null
let deniedMessage = ''

function showMessage(message = '', success = false) {
  statusNode.textContent = message
  statusNode.classList.toggle('success', success)
}

function withTimeout(operation, message, milliseconds = 12000) {
  let timer
  return Promise.race([
    operation,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds)
    }),
  ]).finally(() => clearTimeout(timer))
}

function showGate() {
  gate.hidden = false
  document.body.classList.remove('nexus-authorized')
  loadingNode.hidden = true
  submitButton.disabled = false
  submitButton.textContent = registering ? 'Crear cuenta y solicitar acceso' : 'Ingresar'
}

function setRegistering(value) {
  registering = value
  nameRow.hidden = !value
  nameInput.required = false
  nameInput.autocomplete = value ? 'name' : 'off'
  passwordInput.autocomplete = value ? 'new-password' : 'current-password'
  passwordInput.minLength = value ? 6 : 0
  registerToggle.textContent = value ? 'Ya tengo una cuenta' : 'Registrarme'
  submitButton.textContent = value ? 'Crear cuenta y solicitar acceso' : 'Ingresar'
  showMessage()
}

async function submitAccessRequest(user, displayName) {
  const email = (user.email || '').trim().toLowerCase()
  if (!email) throw new Error('La cuenta necesita un correo electrónico.')
  const requestRef = doc(db, 'accessRequests', `${user.uid}_${appId}`)
  const prior = await getDoc(requestRef)
  if (prior.exists()) {
    const current = prior.data()
    if (current.status === 'PENDIENTE' || current.status === 'APROBADA') return current.status
    await updateDoc(requestRef, {
      status: 'PENDIENTE',
      displayName: displayName || user.displayName || email.split('@')[0],
      createdAt: Date.now(),
    })
    return 'PENDIENTE'
  }
  await setDoc(requestRef, {
    uid: user.uid,
    appId,
    appName,
    email,
    displayName: displayName || user.displayName || email.split('@')[0],
    status: 'PENDIENTE',
    createdAt: Date.now(),
  })
  return 'PENDIENTE'
}

async function registerDevice(user, grant) {
  let deviceKey = localStorage.getItem('agenda27-device-key')
  if (!deviceKey) {
    deviceKey = globalThis.crypto?.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem('agenda27-device-key', deviceKey)
  }
  const deviceRef = doc(db, 'devices', `${user.uid}-${deviceKey}`)
  const current = await getDoc(deviceRef)
  const now = new Date().toISOString()
  if (current.exists()) {
    if (current.data().status === 'REVOCADO') throw new Error('Este dispositivo fue revocado desde Nexus Padre. Pedile al administrador que lo autorice de nuevo.')
    await updateDoc(deviceRef, { lastAccess: now, installedVersion: appVersion })
    return deviceRef
  }
  const owned = await getDocs(query(collection(db, 'devices'), where('uid', '==', user.uid)))
  const active = owned.docs.filter((item) => item.data().appId === appId && item.data().status !== 'REVOCADO')
  const maxDevices = Number(grant.maxDevices) || 2
  if (active.length >= maxDevices) throw new Error(`Esta licencia ya tiene ${maxDevices} dispositivos autorizados. Pedile al administrador que revise los dispositivos en Nexus Padre.`)
  await setDoc(deviceRef, {
    uid: user.uid,
    appId,
    clientId: grant.clientId,
    licenseId: grant.licenseId,
    name: navigator.userAgentData?.platform || navigator.platform || 'Dispositivo web',
    installedVersion: appVersion,
    registeredAt: now,
    lastAccess: now,
    status: 'AUTORIZADO',
  })
  return deviceRef
}

function attachSessionControls(user) {
  const actions = document.querySelector('.top .actions')
  if (!actions) return
  document.getElementById('agenda27AccountInfo')?.remove()
  document.getElementById('agenda27Logout')?.remove()
  const info = document.createElement('span')
  info.id = 'agenda27AccountInfo'
  info.className = 'access-account'
  info.textContent = user.email || 'Cuenta autorizada'
  const logout = document.createElement('button')
  logout.id = 'agenda27Logout'
  logout.type = 'button'
  logout.textContent = 'Cerrar sesión'
  logout.addEventListener('click', () => signOut(auth))
  actions.prepend(logout, info)
}

async function showIntroVideo() {
  let selected = 'nexus'
  try {
    const settings = await getDoc(doc(db, 'publicAppSettings', appId))
    if (settings.exists()) selected = settings.data().introVideo || 'nexus'
  } catch {}
  if (!['nexus', 'colores'].includes(selected)) return
  const sessionKey = `agenda27-intro-${selected}`
  if (sessionStorage.getItem(sessionKey)) return
  const videoName = selected === 'colores' ? 'a' : 'b'
  const overlay = document.createElement('div')
  overlay.className = 'agenda27-intro'
  const video = document.createElement('video')
  video.src = `https://nexuspadre-822f3.web.app/media/nexus-presentacion-${videoName}.mp4`
  video.autoplay = true
  video.muted = true
  video.playsInline = true
  const actions = document.createElement('div')
  actions.className = 'agenda27-intro-actions'
  const brand = document.createElement('span')
  brand.textContent = 'NEXUSDIGITAL'
  const skip = document.createElement('button')
  skip.type = 'button'
  skip.textContent = 'Omitir'
  actions.append(brand, skip)
  overlay.append(video, actions)
  document.body.append(overlay)
  const finish = () => {
    sessionStorage.setItem(sessionKey, '1')
    overlay.remove()
  }
  video.addEventListener('ended', finish, { once: true })
  video.addEventListener('error', finish, { once: true })
  skip.addEventListener('click', finish, { once: true })
  video.play().catch(() => {})
}

async function authorize(user) {
  if (checkingAccess) return
  checkingAccess = true
  document.body.classList.remove('nexus-authorized')
  loadingNode.hidden = false
  submitButton.disabled = true
  submitButton.textContent = 'Verificando…'
  showMessage()
  let phase = 'consultar la licencia'
  try {
    const grantRef = doc(db, 'userAccess', user.uid, 'apps', appId)
    const grantSnapshot = await withTimeout(
      getDoc(grantRef),
      'Firebase tardó demasiado al consultar la licencia. Revisá la conexión e intentá otra vez.',
    )
    const grant = grantSnapshot.exists() ? grantSnapshot.data() : null
    const valid = grant?.status === 'ACTIVA' && (!grant.expiresAtMillis || grant.expiresAtMillis > Date.now())
    if (!valid) {
      phase = 'enviar la solicitud a NexusDigital'
      const status = await withTimeout(
        submitAccessRequest(user),
        'Firebase tardó demasiado al enviar la solicitud. Revisá la conexión e intentá otra vez.',
      )
      showMessage(status === 'APROBADA'
        ? 'Tu aprobación figura en Nexus Padre, pero todavía no hay una licencia activa. Contactá al administrador.'
        : 'Tu solicitud está pendiente de aprobación en Nexus Padre.', true)
      await signOut(auth)
      return
    }
    phase = 'registrar este dispositivo'
    const deviceRef = await withTimeout(
      registerDevice(user, grant),
      'Firebase tardó demasiado al revisar los dispositivos. Revisá la conexión e intentá otra vez.',
      15000,
    )
    grantUnsubscribe?.()
    deviceUnsubscribe?.()
    grantUnsubscribe = onSnapshot(grantRef, (snapshot) => {
      const current = snapshot.exists() ? snapshot.data() : null
      if (current?.status !== 'ACTIVA' || (current.expiresAtMillis && current.expiresAtMillis <= Date.now())) {
        deniedMessage = 'El acceso a Agenda27 fue suspendido o venció. Contactá al administrador.'
        signOut(auth)
      }
    }, () => { deniedMessage = 'No se pudo volver a validar la licencia.'; signOut(auth) })
    deviceUnsubscribe = onSnapshot(deviceRef, (snapshot) => {
      if (!snapshot.exists() || snapshot.data().status === 'REVOCADO') {
        deniedMessage = 'Este dispositivo fue revocado desde Nexus Padre.'
        signOut(auth)
      }
    }, () => { deniedMessage = 'No se pudo validar este dispositivo.'; signOut(auth) })
    window.loadAgendaForAccount(user.uid)
    attachSessionControls(user)
    gate.hidden = true
    document.body.classList.add('nexus-authorized')
  } catch (error) {
    deniedMessage = error.code === 'permission-denied' || error.message === 'Missing or insufficient permissions.'
      ? `NexusDigital rechazó el permiso para ${phase}. Revisá las reglas de Firestore.`
      : error.message || 'No se pudo validar la licencia. Revisá la conexión o consultá al administrador.'
    showMessage(deniedMessage)
    await signOut(auth)
  } finally {
    checkingAccess = false
    loadingNode.hidden = true
    submitButton.disabled = false
  }
}

await showIntroVideo()

registerToggle.addEventListener('click', () => setRegistering(!registering))
document.getElementById('toggleAccessPassword').addEventListener('click', (event) => {
  const visible = passwordInput.type === 'password'
  passwordInput.type = visible ? 'text' : 'password'
  event.currentTarget.textContent = visible ? 'Ocultar' : 'Ver'
})
document.getElementById('resetAccessPassword').addEventListener('click', async () => {
  const email = emailInput.value.trim()
  if (!email) return showMessage('Escribí tu correo y volvé a tocar “Olvidé mi contraseña”.')
  try {
    await sendPasswordResetEmail(auth, email)
    showMessage('Te enviamos un enlace para restablecer la contraseña.', true)
  } catch {
    showMessage('No se pudo enviar el correo. Revisá la dirección o consultá al administrador.')
  }
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  submitButton.disabled = true
  submitButton.textContent = registering ? 'Creando cuenta…' : 'Ingresando…'
  showMessage()
  try {
    if (registering) {
      const name = nameInput.value.trim()
      registrationInProgress = true
      const credential = await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value)
      if (name) await updateProfile(credential.user, { displayName: name })
      await submitAccessRequest(credential.user, name || emailInput.value.trim().split('@')[0])
      await signOut(auth)
      setRegistering(false)
      showMessage('Solicitud enviada a Nexus Padre. Cuando la aprueben, ingresá con este correo y contraseña.', true)
    } else {
      signInPending = true
      const signInTimeout = setTimeout(() => {
        if (!signInPending || auth.currentUser) return
        submitButton.disabled = false
        submitButton.textContent = 'Ingresar'
        showMessage('Firebase está tardando en responder. Revisá la conexión y probá una sola vez más.')
      }, 15000)
      try {
        const credential = await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value)
        submitButton.textContent = 'Verificando…'
        await authorize(credential.user)
      } finally {
        signInPending = false
        clearTimeout(signInTimeout)
      }
    }
  } catch (error) {
    const messages = {
      'auth/invalid-credential': 'El correo o la contraseña no coinciden.',
      'auth/email-already-in-use': 'Ese correo ya tiene una cuenta. Ingresá con tu contraseña para solicitar acceso.',
      'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
      'auth/user-disabled': 'La cuenta está deshabilitada. Contactá al administrador.',
      'auth/too-many-requests': 'Hubo varios intentos. Esperá un momento y volvé a probar.',
      'auth/invalid-email': 'Revisá el formato del correo electrónico.',
    }
    showMessage(messages[error.code] || error.message || 'No se pudo completar el acceso. Revisá el correo, la contraseña y la conexión.')
    if (registering && auth.currentUser) await signOut(auth)
  } finally {
    registrationInProgress = false
    // After Firebase sign-in, onAuthStateChanged owns the button while the
    // account and license checks run. Reset it here only if sign-in failed or
    // registration has already signed out.
    if (!auth.currentUser) {
      submitButton.disabled = false
      submitButton.textContent = registering ? 'Crear cuenta y solicitar acceso' : 'Ingresar'
    }
  }
})

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    grantUnsubscribe?.(); grantUnsubscribe = null
    deviceUnsubscribe?.(); deviceUnsubscribe = null
    showGate()
    if (deniedMessage) { showMessage(deniedMessage); deniedMessage = '' }
    return
  }
  if (registrationInProgress) return
  await authorize(user)
})

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
}
