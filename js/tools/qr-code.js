// QR code generator - uses qrcodejs (loaded from CDN), runs fully client-side
(function () {
  const textInput = document.getElementById('qr-text');
  const sizeSelect = document.getElementById('qr-size');
  const generateBtn = document.getElementById('generate-btn');
  const result = document.getElementById('qr-result');
  const canvasContainer = document.getElementById('qr-canvas');
  const downloadBtn = document.getElementById('download-btn');
  const errorBox = document.getElementById('qr-error');

  generateBtn.addEventListener('click', generate);
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generate();
  });

  function generate() {
    const text = textInput.value.trim();
    hideError();

    if (!text) {
      showError('Please enter some text or a link first.');
      return;
    }

    if (typeof QRCode === 'undefined') {
      showError('QR code library failed to load. Check your internet connection and reload the page.');
      return;
    }

    const size = parseInt(sizeSelect.value, 10);
    canvasContainer.innerHTML = '';

    try {
      new QRCode(canvasContainer, {
        text: text,
        width: size,
        height: size,
        colorDark: '#000000',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M,
      });
    } catch (err) {
      showError('Could not generate the QR code. The text may be too long.');
      return;
    }

    result.classList.remove('d-none');

    // qrcodejs renders a canvas (and an img). Wire up the download link.
    setTimeout(() => {
      const canvas = canvasContainer.querySelector('canvas');
      const img = canvasContainer.querySelector('img');
      const dataUrl = canvas ? canvas.toDataURL('image/png') : img ? img.src : null;
      if (dataUrl) downloadBtn.href = dataUrl;
    }, 50);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('d-none');
  }

  function hideError() {
    errorBox.classList.add('d-none');
  }
})();
