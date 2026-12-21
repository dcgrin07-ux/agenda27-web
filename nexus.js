// Contactos y sincronización opcional de NEXUSDIGITAL.
let googleToken='', cloudFile='', baseline='', syncTimer, syncing=false, googleLoading=false;
data.contacts ||= [];
const snapshot=()=>JSON.stringify(data);
const clientId=()=>localStorage.getItem('nexusGoogleClientId') || window.NEXUS_CONFIG?.googleClientId || '';
const oldSave=save;
save=function(){oldSave();if(googleToken&&cloudFile){clearTimeout(syncTimer);syncTimer=setTimeout(()=>sync(false),1200)}};
function contactLinks(c){
  const phone=(c.phone||'').replace(/[^\d+]/g,''), wa=phone.replace(/\D/g,'');
  return '<div class="contact-actions">'+
    (phone?'<a href="tel:'+esc(phone)+'">Llamar</a>':'')+
    (wa?'<a href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener">WhatsApp</a>':'')+
    (c.email?'<a href="mailto:'+encodeURIComponent(c.email)+'">Correo</a>':'')+'</div>';
}
function contactsPanel(){
  modal('Contactos',`
    <p class="muted">Guarda contactos en tu agenda. Puedes elegirlos desde el teléfono si tu navegador ofrece esa función.</p>
    <div class="sync-actions"><button id="pickContact">Elegir del teléfono</button></div>
    <div id="contactList">${data.contacts.map(c=>`<div class="task"><div class="contact-detail"><strong>${esc(c.name)}</strong>${c.phone?`<div class="muted">${esc(c.phone)}</div>`:''}${contactLinks(c)}</div><button data-remove-contact="${esc(c.id)}">Quitar</button></div>`).join('')||'<p class="empty">Todavía no hay contactos.</p>'}</div>
    <form id="contactForm"><label class="field"><span>Nombre</span><input id="contactName" required></label>
    <label class="field"><span>Teléfono con código de país</span><input id="contactPhone" type="tel" placeholder="+54…"></label>
    <label class="field"><span>Correo</span><input id="contactEmail" type="email"></label>
    <label class="field"><span>Cumpleaños (opcional)</span><input id="contactBirth" type="date"></label>
    <button class="primary">Guardar contacto</button></form>`);
  $('pickContact').onclick=async()=>{
    if(!('contacts' in navigator)||!('ContactsManager' in window)){toast('Este navegador no permite elegir contactos. Puedes añadirlos manualmente.');return}
    try{
      const props=await navigator.contacts.getProperties();
      const selected=await navigator.contacts.select(['name','tel','email'].filter(p=>props.includes(p)),{multiple:true});
      selected.forEach(c=>data.contacts.push({id:id(),name:c.name?.[0]||'Contacto',phone:c.tel?.[0]||'',email:c.email?.[0]||''}));
      save();contactsPanel();
    }catch(e){toast('No se seleccionaron contactos.')}
  };
  $('contactForm').onsubmit=e=>{e.preventDefault();let name=$('contactName').value.trim();if(!name)return;
    data.contacts.push({id:id(),name,phone:$('contactPhone').value.trim(),email:$('contactEmail').value.trim()});
    let birth=$('contactBirth').value;if(birth)data.birthdays.push({id:id(),name,date:birth});
    save();contactsPanel();toast('Contacto guardado');
  };
  $('modalBody').querySelectorAll('[data-remove-contact]').forEach(b=>b.onclick=()=>{data.contacts=data.contacts.filter(c=>c.id!==b.dataset.removeContact);save();contactsPanel()});
}
function exportData(){
  let url=URL.createObjectURL(new Blob([JSON.stringify({format:'nexus-agenda-1',data},null,2)],{type:'application/json'}));
  let a=document.createElement('a');a.href=url;a.download='NEXUSDIGITAL-agenda-2027.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function validData(d){return d&&Array.isArray(d.tasks)&&Array.isArray(d.notes)&&Array.isArray(d.birthdays)&&Array.isArray(d.alarms)&&Array.isArray(d.modules)&&Array.isArray(d.topics)}
function accountPanel(){
  modal('Cuenta y sincronización',`
    <p class="muted">Conecta una cuenta de Google para compartir una copia de esta agenda entre dispositivos. La copia incluye notas, contactos y el registro del ciclo si los guardaste.</p>
    <p class="sync-message" id="syncState">${googleToken?'Cuenta conectada durante esta sesión.':'Sin conexión a Google Drive.'}</p>
    <div class="sync-actions"><button class="primary" id="connectGoogle">${googleToken?'Reconectar':'Conectar Google'}</button>
    <button id="syncNow" ${googleToken?'':'disabled'}>Sincronizar</button><button id="disconnect" ${googleToken?'':'disabled'}>Desconectar</button></div>
    <div class="field"><span>Copias locales</span><div class="sync-actions"><button id="exportData">Exportar</button><button id="importData">Importar</button><input id="importFile" type="file" accept=".json,application/json" class="hidden"></div></div>
    <details><summary>Configuración del proyecto</summary><label class="field"><span>ID público del cliente web de Google</span><input id="clientId" style="width:100%" value="${esc(clientId())}" placeholder="…apps.googleusercontent.com"></label><button id="saveClient">Guardar ID</button><p class="muted small">El proyecto debe tener Google Drive API habilitada y el origen de esta aplicación registrado en Google.</p></details>`);
  $('connectGoogle').onclick=connectGoogle;$('syncNow').onclick=()=>sync(true);
  $('disconnect').onclick=()=>{googleToken='';cloudFile='';baseline='';clearTimeout(syncTimer);accountPanel();toast('Desconectado de esta sesión')};
  $('exportData').onclick=exportData;$('importData').onclick=()=>$('importFile').click();
  $('importFile').onchange=async e=>{try{let f=e.target.files[0];if(!f)return;let obj=JSON.parse(await f.text());if(!validData(obj.data))throw Error();chooseImport(obj.data)}catch{toast('El archivo no es una copia válida.')}};
  $('saveClient').onclick=()=>{localStorage.setItem('nexusGoogleClientId',$('clientId').value.trim());googleToken='';cloudFile='';baseline='';accountPanel();toast('Configuración guardada')};
}
function chooseImport(incoming){
  modal('Importar copia',`<p class="muted">La importación reemplazará la agenda local actual.</p><div class="sync-actions"><button id="confirmImport" class="primary">Reemplazar</button><button id="backupFirst">Exportar actual</button></div>`);
  $('backupFirst').onclick=exportData;$('confirmImport').onclick=()=>{data={...defaults,...incoming,contacts:incoming.contacts||[]};save();refresh();closeModal();toast('Copia importada')};
}
function loadGoogle(){
  if(window.google?.accounts?.oauth2||googleLoading)return;
  googleLoading=true;let s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=()=>{googleLoading=false;toast('Google está listo. Pulsa Conectar Google.')};
  s.onerror=()=>{googleLoading=false;toast('No se pudo cargar Google. Revisa tu conexión.')};document.head.appendChild(s);
}
function connectGoogle(){
  if(!clientId()){toast('Falta configurar el ID público de Google en la sección del proyecto.');return}
  if(!window.google?.accounts?.oauth2){loadGoogle();toast('Cargando Google. Vuelve a pulsar Conectar.');return}
  try{
    const client=google.accounts.oauth2.initTokenClient({client_id:clientId(),scope:'https://www.googleapis.com/auth/drive.appdata',
      callback:async r=>{if(r.error||!r.access_token){toast('No se completó la conexión.');return}
        googleToken=r.access_token;cloudFile='';baseline='';await sync(true);},
      error_callback:()=>toast('Se canceló o falló la conexión con Google.')});
    client.requestAccessToken({prompt:''});
  }catch{toast('No se pudo iniciar Google. Revisa la configuración del proyecto.')}
}
async function drive(url,options={}){
  let r=await fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+googleToken}});
  if(!r.ok){if(r.status===401){googleToken='';throw Error('La sesión venció. Conecta Google nuevamente.')}throw Error('Google Drive devolvió un error ('+r.status+').')}
  return r;
}
const api='https://www.googleapis.com/drive/v3/files',upload='https://www.googleapis.com/upload/drive/v3/files';
async function findCloud(){
  let q=new URLSearchParams({spaces:'appDataFolder',q:"name = 'nexus-agenda-2027.json'",fields:'files(id,modifiedTime)',pageSize:'100'});
  let result=await (await drive(api+'?'+q)).json();return result.files?.[0]?.id||'';
}
async function readCloud(fid){return await (await drive(api+'/'+encodeURIComponent(fid)+'?alt=media')).json()}
async function writeCloud(){
  const body=JSON.stringify({format:'nexus-agenda-1',data});
  if(cloudFile){await drive(upload+'/'+encodeURIComponent(cloudFile)+'?uploadType=media',{method:'PATCH',headers:{'Content-Type':'application/json'},body})}
  else{
    let boundary='nexus_'+Date.now(),meta=JSON.stringify({name:'nexus-agenda-2027.json',parents:['appDataFolder'],mimeType:'application/json'});
    let multipart='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+body+'\r\n--'+boundary+'--';
    let r=await (await drive(upload+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:multipart})).json();cloudFile=r.id;
  }
  baseline=JSON.stringify(JSON.parse(body).data);
}
function resolveCloud(remote){
  modal('Hay dos versiones de la agenda',`<p class="muted">Elige qué versión conservar. Puedes exportar la versión local antes de continuar.</p>
    <div class="sync-actions"><button id="useCloud" class="primary">Usar la de Google</button><button id="useLocal">Usar la local</button><button id="keepBackup">Exportar local</button></div>`);
  $('keepBackup').onclick=exportData;
  $('useCloud').onclick=()=>{data={...defaults,...remote,contacts:remote.contacts||[]};baseline=JSON.stringify(remote);oldSave();refresh();closeModal();toast('Versión de Google cargada')};
  $('useLocal').onclick=async()=>{try{await writeCloud();closeModal();toast('Versión local subida')}catch(e){toast(e.message)}};
}
async function sync(show){
  if(!googleToken||syncing)return;syncing=true;
  try{
    if(!cloudFile)cloudFile=await findCloud();
    if(!cloudFile){await writeCloud();if(show){closeModal();toast('Agenda subida a Google Drive')}return}
    let remote=await readCloud(cloudFile);if(!validData(remote.data))throw Error('La copia de Google no tiene un formato compatible.');
    let remoteStr=JSON.stringify(remote.data),localStr=snapshot();
    if(remoteStr===localStr){baseline=localStr;if(show)toast('Agenda sincronizada');return}
    if(baseline&&localStr===baseline){data={...defaults,...remote.data,contacts:remote.data.contacts||[]};baseline=JSON.stringify(data);oldSave();refresh();if(show)toast('Agenda actualizada desde Google');return}
    if(baseline&&remoteStr===baseline){await writeCloud();if(show)toast('Cambios sincronizados');return}
    const empty=!data.tasks.length&&!data.notes.length&&!data.birthdays.length&&!data.alarms.length&&!data.contacts.length&&!data.cycle&&!data.photo;
    if(!baseline&&empty){data={...defaults,...remote.data,contacts:remote.data.contacts||[]};baseline=JSON.stringify(data);oldSave();refresh();closeModal();toast('Agenda recuperada de Google');return}
    resolveCloud(remote.data);
  }catch(e){toast(e.message||'No se pudo sincronizar.')}finally{syncing=false}
}
$('contactsBtn').onclick=contactsPanel;$('accountBtn').onclick=accountPanel;
if('serviceWorker' in navigator&&location.protocol!=='file:')window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
