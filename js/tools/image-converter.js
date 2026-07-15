// Universal image converter (PNG / JPG / WebP) - runs fully client-side using canvas
(function () {
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const results = document.getElementById('results');
  const resultsActions = document.getElementById('results-actions');
  const downloadAllBtn = document.getElementById('download-all');
  const clearAllBtn = document.getElementById('clear-all');
  const formatSelect = document.getElementById('output-format');
  const qualityInput = document.getElementById('quality');
  const qualityValue = document.getElementById('quality-value');

  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

  /** @type {{name: string, url: string}[]} */
  let converted = [];

  qualityInput.addEventListener('input', () => {
    qualityValue.textContent = qualityInput.value;
  });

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
  dropZone.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));
  fileInput.addEventListener('change', () => {
    handleFiles(fileInput.files);
    fileInput.value = '';
  });

  function handleFiles(fileList) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showError('No image files detected.');
      return;
    }
    files.forEach(convertFile);
  }

  function convertFile(file) {
    const outType = formatSelect.value;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');

      // JPG has no transparency: fill with white first
      if (outType === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(objectUrl);

      const quality = parseInt(qualityInput.value, 10) / 100;

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            showError(`Failed to convert "${file.name}".`);
            return;
          }
          const newName = file.name.replace(/\.[^.]+$/, '') + '.' + EXT[outType];
          const url = URL.createObjectURL(blob);
          converted.push({ name: newName, url });
          renderResult(file, newName, url, blob.size, canvas.width, canvas.height);
          updateActions();
        },
        outType,
        outType === 'image/png' ? undefined : quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showError(`Could not read "${file.name}". Unsupported or corrupted image?`);
    };

    img.src = objectUrl;
  }

  function renderResult(file, name, url, newSize, w, h) {
    const col = document.createElement('div');
    col.className = 'col-sm-6 col-lg-4';
    col.innerHTML = `
      <div class="card shadow-sm h-100">
        <img src="${url}" class="card-img-top" alt="${escapeHtml(name)}">
        <div class="card-body d-flex flex-column">
          <p class="card-text text-break mb-1">${escapeHtml(name)}</p>
          <p class="text-muted small mb-3">${w} × ${h} px · ${formatSize(file.size)} → ${formatSize(newSize)}</p>
          <a href="${url}" download="${escapeHtml(name)}" class="btn btn-outline-primary btn-sm mt-auto">Download</a>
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

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function showError(message) {
    const alert = document.createElement('div');
    alert.className = 'alert alert-warning col-12';
    alert.textContent = message;
    results.appendChild(alert);
    setTimeout(() => alert.remove(), 5000);
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
})();
