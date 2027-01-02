// ======================================================
// SERIAL SCAN — shared by the seller order page (serial sent) and the buyer
// return form (serial returned). Turns a camera photo into:
//   { image: JPEG data URL (max 1600px), barcode: '' | value the phone read }
// Chrome on Android reads barcodes on the device for free (BarcodeDetector);
// elsewhere barcode is '' and the server reads the photo instead.
// ======================================================
(function () {
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open that photo')); };
      img.src = url;
    });
  }
  // A phone photo is often 4–8MB; the server takes up to 2.5MB.
  function compress(img) {
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }
  async function detectBarcode(img) {
    if (!('BarcodeDetector' in window)) return '';
    try {
      const wanted = ['code_128', 'code_39', 'ean_13', 'qr_code', 'data_matrix'];
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const formats = wanted.filter(f => supported.includes(f));
      if (!formats.length) return '';
      const codes = (await new window.BarcodeDetector({ formats }).detect(img))
        .map(b => String(b.rawValue || '').trim()).filter(Boolean);
      return codes.find(v => /^\d{15}$/.test(v))                  // IMEI
          || codes.find(v => /^[A-Za-z0-9\-\/.]{6,30}$/.test(v))
          || '';
    } catch { return ''; }
  }
  window.s4lSerialPhoto = async function (file) {
    const { img, url } = await loadImage(file);
    try {
      const barcode = await detectBarcode(img);
      return { image: compress(img), barcode };
    } finally {
      URL.revokeObjectURL(url);
    }
  };
})();
