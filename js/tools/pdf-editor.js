// PDF Page Editor - move / split / merge PDF pages, fully client-side
// Uses pdf.js for thumbnails and pdf-lib for editing/exporting.
(function () {
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const loading = document.getElementById('loading');
  const editor = document.getElementById('editor');
  const pagesGrid = document.getElementById('pages-grid');
  const exportAllBtn = document.getElementById('export-all');
  const extractBtn = document.getElementById('extract-selected');
  const deleteBtn = document.getElementById('delete-selected');
  const splitEachBtn = document.getElementById('split-each');
  const clearAllBtn = document.getElementById('clear-all');
  const pageCountBadge = document.getElementById('page-count');
  const selectedCountBadge = document.getElementById('selected-count');
  const errorBox = document.getElementById('pdf-error');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  /** Loaded source documents: docId -> { name, bytes (ArrayBuffer copy for pdf-lib) } */
  const sourceDocs = new Map();
  let nextDocId = 0;
  let nextPageUid = 0;

  /** Current page list, in display order: { uid, docId, pageIndex, selected, canvas } */
  let pages = [];

  let baseName = 'document';

  // --- File loading ---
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

  async function handleFiles(fileList) {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length === 0) {
      showError('No PDF files detected. Please select .pdf documents.');
      return;
    }

    hideError();
    loading.classList.remove('d-none');

    for (const file of files) {
      try {
        await loadPdf(file);
      } catch (err) {
        console.error(err);
        showError(`Could not read "${file.name}". Is it a valid (non password-protected) PDF?`);
      }
    }

    loading.classList.add('d-none');
    if (pages.length > 0) {
      if (sourceDocs.size === 1) baseName = files[0].name.replace(/\.pdf$/i, '');
      editor.classList.remove('d-none');
      updateToolbar();
    }
  }

  async function loadPdf(file) {
    const bytes = await file.arrayBuffer();
    const docId = nextDocId++;
    // Keep an untouched copy for pdf-lib (pdf.js may transfer/detach buffers)
    sourceDocs.set(docId, { name: file.name, bytes: bytes.slice(0) });

    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;

    for (let i = 0; i < pdf.numPages; i++) {
      const pdfPage = await pdf.getPage(i + 1);
      const viewport = pdfPage.getViewport({ scale: 1 });
      const scale = 180 / viewport.width;
      const scaled = pdfPage.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = scaled.width;
      canvas.height = scaled.height;
      await pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: scaled }).promise;

      const page = {
        uid: nextPageUid++,
        docId,
        pageIndex: i,
        selected: false,
        canvas,
        sourceName: file.name,
        sourcePageNum: i + 1,
      };
      pages.push(page);
      pagesGrid.appendChild(buildCard(page));
    }
  }

  // --- Rendering ---
  function buildCard(page) {
    const card = document.createElement('div');
    card.className = 'pdf-page-card';
    card.draggable = true;
    card.dataset.uid = page.uid;

    const thumb = document.createElement('div');
    thumb.className = 'pdf-page-thumb';
    thumb.appendChild(page.canvas);

    const label = document.createElement('div');
    label.className = 'pdf-page-label';
    label.title = `${page.sourceName} - page ${page.sourcePageNum}`;

    card.appendChild(thumb);
    card.appendChild(label);

    // Selection
    card.addEventListener('click', () => {
      page.selected = !page.selected;
      card.classList.toggle('pdf-page-selected', page.selected);
      updateToolbar();
    });

    // Drag to reorder
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(page.uid));
      card.classList.add('pdf-page-dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('pdf-page-dragging'));
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      const draggedUid = parseInt(e.dataTransfer.getData('text/plain'), 10);
      if (isNaN(draggedUid) || draggedUid === page.uid) return;
      movePage(draggedUid, page.uid, e);
    });

    return card;
  }

  function movePage(draggedUid, targetUid, event) {
    const fromIdx = pages.findIndex((p) => p.uid === draggedUid);
    let toIdx = pages.findIndex((p) => p.uid === targetUid);
    if (fromIdx < 0 || toIdx < 0) return;

    // Drop on left half = insert before, right half = insert after
    const targetCard = pagesGrid.querySelector(`[data-uid="${targetUid}"]`);
    const rect = targetCard.getBoundingClientRect();
    const after = event.clientX > rect.left + rect.width / 2;

    const [moved] = pages.splice(fromIdx, 1);
    toIdx = pages.findIndex((p) => p.uid === targetUid);
    pages.splice(after ? toIdx + 1 : toIdx, 0, moved);

    reorderDom();
    updateToolbar();
  }

  function reorderDom() {
    pages.forEach((p) => {
      pagesGrid.appendChild(pagesGrid.querySelector(`[data-uid="${p.uid}"]`));
    });
    renumber();
  }

  function renumber() {
    pages.forEach((p, i) => {
      const card = pagesGrid.querySelector(`[data-uid="${p.uid}"]`);
      card.querySelector('.pdf-page-label').textContent =
        `${i + 1} · ${truncate(p.sourceName, 14)} p.${p.sourcePageNum}`;
    });
  }

  function updateToolbar() {
    const selected = pages.filter((p) => p.selected).length;
    pageCountBadge.textContent = `${pages.length} page${pages.length > 1 ? 's' : ''}`;
    selectedCountBadge.textContent = selected || '';
    extractBtn.disabled = selected === 0;
    deleteBtn.disabled = selected === 0;
    exportAllBtn.disabled = pages.length === 0;
    splitEachBtn.disabled = pages.length === 0;
    renumber();
  }

  // --- Actions ---
  exportAllBtn.addEventListener('click', () =>
    exportPages(pages, `${baseName}-edited.pdf`)
  );

  extractBtn.addEventListener('click', () =>
    exportPages(pages.filter((p) => p.selected), `${baseName}-extract.pdf`)
  );

  deleteBtn.addEventListener('click', () => {
    pages.filter((p) => p.selected).forEach((p) => {
      pagesGrid.querySelector(`[data-uid="${p.uid}"]`).remove();
    });
    pages = pages.filter((p) => !p.selected);
    if (pages.length === 0) resetAll();
    else updateToolbar();
  });

  splitEachBtn.addEventListener('click', async () => {
    for (let i = 0; i < pages.length; i++) {
      await exportPages([pages[i]], `${baseName}-page-${i + 1}.pdf`);
    }
  });

  clearAllBtn.addEventListener('click', resetAll);

  function resetAll() {
    pages = [];
    sourceDocs.clear();
    pagesGrid.innerHTML = '';
    editor.classList.add('d-none');
    hideError();
  }

  async function exportPages(pageList, filename) {
    if (pageList.length === 0) return;
    hideError();
    try {
      const { PDFDocument } = PDFLib;
      const out = await PDFDocument.create();

      // Load each source doc once
      const loaded = new Map();
      for (const p of pageList) {
        if (!loaded.has(p.docId)) {
          loaded.set(p.docId, await PDFDocument.load(sourceDocs.get(p.docId).bytes));
        }
      }

      for (const p of pageList) {
        const [copied] = await out.copyPages(loaded.get(p.docId), [p.pageIndex]);
        out.addPage(copied);
      }

      const bytes = await out.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      console.error(err);
      showError('Failed to export the PDF. The document may be encrypted or corrupted.');
    }
  }

  // --- Helpers ---
  function truncate(str, len) {
    return str.length > len ? str.slice(0, len - 1) + '…' : str;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('d-none');
  }

  function hideError() {
    errorBox.classList.add('d-none');
  }
})();
