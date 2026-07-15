// WebP to PNG converter - runs fully client-side using canvas
(function () {
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const results = document.getElementById('results');
  const resultsActions = document.getElementById('results-actions');
  const downloadAllBtn = document.getElementById('download-all');
  const clearAllBtn = document.getElementById('clear-all');

  /** @type {{name: string, url: string}[]} */
  let converted = [];

  // --- Drag & drop handling ---
  ['dragenter', 'dragover'].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drop-zone-active');
    })
  );

  ['dragleave', 'drop'].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drop-zone-active');
    })
  );

  dropZone.addEventListener('drop', (e) => {
    handleFiles(e.dataTransfer.files);
  });

  fileInput.addEventListener('change', () => {
    handleFiles(fileInput.files);
    fileInput.value = '';
  });

  function handleFiles(fileList) {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'image/webp' || f.name.toLowerCase().endsWith('.webp')
    );

    if (files.length === 0) {
      showError('No WebP files detected. Please select .webp images.');
      return;
    }

    files.forEach(convertFile);
  }

  function convertFile(file) {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(objectUrl);

      canvas.toBlob((blob) => {
        if (!blob) {
          showError(`Failed to convert "${file.name}".`);
          return;
        }
        const pngName = file.name.replace(/\.webp$/i, '') + '.png';
        const pngUrl = URL.createObjectURL(blob);
        converted.push({ name: pngName, url: pngUrl });
        renderResult(pngName, pngUrl, canvas.width, canvas.height);
        updateActions();
      }, 'image/png');
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showError(`Could not read "${file.name}". Is it a valid WebP image?`);
    };

    img.src = objectUrl;
  }

  function renderResult(name, url, width, height) {
    const col = document.createElement('div');
    col.className = 'col-sm-6 col-lg-4';
    col.innerHTML = `
      <div class="card shadow-sm h-100">
        <img src="${url}" class="card-img-top" alt="${escapeHtml(name)}">
        <div class="card-body d-flex flex-column">
          <p class="card-text text-break mb-1">${escapeHtml(name)}</p>
          <p class="text-muted small mb-3">${width} × ${height} px</p>
          <a href="${url}" download="${escapeHtml(name)}" class="btn btn-outline-primary btn-sm mt-auto">Download PNG</a>
        </div>
      </div>`;
    results.appendChild(col);
  }

  function updateActions() {
    resultsActions.classList.toggle('d-none', converted.length === 0);
  }

  downloadAllBtn.addEventListener('click', () => {
    converted.forEach(({ name, url }) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  });

  clearAllBtn.addEventListener('click', () => {
    converted.forEach(({ url }) => URL.revokeObjectURL(url));
    converted = [];
    results.innerHTML = '';
    updateActions();
  });

  function showError(message) {
    const alert = document.createElement('div');
    alert.className = 'alert alert-warning col-12';
    alert.textContent = message;
    results.appendChild(alert);
    setTimeout(() => alert.remove(), 5000);
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }
})();
