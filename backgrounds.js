// Ajustes de imagen para fondos personales.
const originalAppearance = appearance;
appearance = function () {
  originalAppearance();
  if (data.photo) {
    const fit = data.photoFit === 'contain' ? 'contain' : 'cover';
    document.body.style.setProperty('--bg', 'url("' + data.photo + '") center / ' + fit + ' no-repeat, #302448');
  }
};

function photoStore(mode, key, value) {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(Error('Almacenamiento no disponible')); return; }
    const open = indexedDB.open('nexus-backgrounds', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('originals');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('originals', mode === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('originals');
      const request = mode === 'get' ? store.get(key) : mode === 'delete' ? store.delete(key) : store.put(value, key);
      let result;
      request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

function loadPhoto(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(Error('No se pudo abrir la imagen.')); };
    image.src = url;
  });
}

function sharpenPhoto(context, width, height) {
  const frame = context.getImageData(0, 0, width, height);
  const pixels = frame.data, source = new Uint8ClampedArray(pixels), stride = width * 4;
  const amount = 0.3;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * stride + x * 4;
      for (let c = 0; c < 3; c++) {
        const v = source[i + c];
        const average = (source[i + c - 4] + source[i + c + 4] +
          source[i + c - stride] + source[i + c + stride]) / 4;
        pixels[i + c] = v + amount * (v - average);
      }
    }
  }
  context.putImageData(frame, 0, 0);
}

async function processPhoto(blob, limit, sharp) {
  const image = await loadPhoto(blob);
  const originalWidth = image.naturalWidth, originalHeight = image.naturalHeight;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: sharp });
  if (!context) throw Error('No se pudo preparar la imagen.');
  let max = limit, quality = 0.94, encoded;
  // Mantiene espacio para los demás datos guardados en el navegador.
  for (let attempt = 0; attempt < 9; attempt++) {
    const scale = Math.min(1, max / Math.max(originalWidth, originalHeight));
    canvas.width = Math.max(1, Math.round(originalWidth * scale));
    canvas.height = Math.max(1, Math.round(originalHeight * scale));
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#302448';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (sharp && canvas.width > 2 && canvas.height > 2) sharpenPhoto(context, canvas.width, canvas.height);
    encoded = canvas.toDataURL('image/jpeg', quality);
    if (encoded.length <= 2000000) break;
    if (quality > 0.82) quality -= 0.04;
    else max = Math.round(max * 0.8);
  }
  if (!encoded || encoded === 'data:,' || encoded.length > 2000000) throw Error('La imagen es demasiado grande para guardarla.');
  return { encoded, width: canvas.width, height: canvas.height, originalWidth, originalHeight };
}

async function usePhoto(blob, isNew) {
  const limit = Number(data.photoLimit || 3840);
  const result = await processPhoto(blob, limit, !!data.photoSharp);
  if (isNew) {
    const previousId = data.photoSourceId;
    const sourceId = id();
    try { await photoStore('put', sourceId, blob); data.photoSourceId = sourceId; }
    catch { data.photoSourceId = ''; }
    if (previousId && previousId !== data.photoSourceId) {
      try { await photoStore('delete', previousId); } catch {}
    }
  }
  data.photo = result.encoded;
  data.photoWidth = result.width;
  data.photoHeight = result.height;
  data.photoOriginalWidth = result.originalWidth;
  data.photoOriginalHeight = result.originalHeight;
  appearance(); save();
  const info = $('photoInfo');
  if (info) info.textContent = photoDescription();
  const short = Math.min(result.originalWidth, result.originalHeight);
  toast(short < 900 ? 'La imagen tiene poca resolución. Prueba una de mayor tamaño.' : 'Fondo actualizado');
}

function photoDescription() {
  if (!data.photo) return 'Carga una foto de buena resolución para personalizar el fondo.';
  if (!data.photoWidth) return 'Fondo anterior. Puedes volver a cargar el archivo original para recuperar su máxima calidad.';
  return 'Guardado a ' + data.photoWidth + ' × ' + data.photoHeight + ' píxeles. Original: ' +
    data.photoOriginalWidth + ' × ' + data.photoOriginalHeight + '.';
}

function setupBackgroundControls() {
  const photo = $('photo');
  if (!photo) return;
  const controls = document.createElement('div');
  controls.className = 'photo-controls';
  controls.innerHTML =
    '<p class="muted small" id="photoInfo"></p>' +
    '<label class="field"><span>Encuadre</span><select id="photoFit"><option value="cover">Rellenar y recortar</option><option value="contain">Mostrar imagen completa</option></select></label>' +
    '<label class="field"><span>Calidad máxima</span><select id="photoLimit"><option value="3840">Alta · 3840 px</option><option value="2560">Equilibrada · 2560 px</option><option value="1600">Ahorro · 1600 px</option></select></label>' +
    '<label class="field"><input type="checkbox" id="photoSharp"> Nitidez suave</label>' +
    '<button id="reprocessPhoto">Aplicar calidad al fondo actual</button>' +
    '<p class="muted small" style="margin-top:8px">La nitidez puede mejorar los bordes. Para recuperar detalle se necesita una imagen original de mayor resolución.</p>';
  photo.closest('.field').after(controls);
  document.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => {
    const previousId = data.photoSourceId;
    data.photoSourceId = '';
    save();
    if (previousId) photoStore('delete', previousId).catch(() => {});
  }, { once: true }));
  $('photoInfo').textContent = photoDescription();
  $('photoFit').value = data.photoFit || 'cover';
  $('photoLimit').value = String(data.photoLimit || 3840);
  $('photoSharp').checked = !!data.photoSharp;
  $('photoFit').onchange = e => { data.photoFit = e.target.value; appearance(); save(); };
  $('photoLimit').onchange = e => { data.photoLimit = Number(e.target.value); save(); };
  $('photoSharp').onchange = e => { data.photoSharp = e.target.checked; save(); };
  photo.onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { await usePhoto(file, true); } catch (error) { toast(error.message); }
    photo.value = '';
  };
  $('reprocessPhoto').onclick = async () => {
    if (!data.photo) { toast('Primero carga una imagen.'); return; }
    const button = $('reprocessPhoto'); button.disabled = true;
    try {
      let original;
      if (data.photoSourceId) {
        try { original = await photoStore('get', data.photoSourceId); } catch {}
      }
      if (!original) {
        original = await (await fetch(data.photo)).blob();
        toast('Se usará el fondo guardado. Para máxima calidad, vuelve a cargar el original.');
      }
      await usePhoto(original, false);
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  };
}

const previousSettings = settings;
settings = function () { previousSettings(); setupBackgroundControls(); };
$('settings').onclick = settings;
appearance();
