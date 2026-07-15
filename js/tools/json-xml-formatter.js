// JSON / XML formatter, minifier & validator - runs fully client-side
(function () {
  const langSelect = document.getElementById('lang-select');
  const indentSelect = document.getElementById('indent-select');
  const formatBtn = document.getElementById('format-btn');
  const minifyBtn = document.getElementById('minify-btn');
  const copyBtn = document.getElementById('copy-btn');
  const clearBtn = document.getElementById('clear-btn');
  const statusBox = document.getElementById('status');
  const inputArea = document.getElementById('input-area');
  const outputArea = document.getElementById('output-area');

  formatBtn.addEventListener('click', () => run('format'));
  minifyBtn.addEventListener('click', () => run('minify'));

  clearBtn.addEventListener('click', () => {
    inputArea.value = '';
    outputArea.value = '';
    copyBtn.disabled = true;
    hideStatus();
  });

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(outputArea.value);
      const old = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      setTimeout(() => (copyBtn.textContent = old), 1500);
    } catch {
      outputArea.select();
      document.execCommand('copy');
    }
  });

  function run(mode) {
    const text = inputArea.value.trim();
    hideStatus();
    outputArea.value = '';
    copyBtn.disabled = true;

    if (!text) {
      showStatus('warning', 'Please paste some JSON or XML first.');
      return;
    }

    let lang = langSelect.value;
    if (lang === 'auto') lang = text.startsWith('<') ? 'xml' : 'json';

    const indent = indentSelect.value === 'tab' ? '\t' : ' '.repeat(parseInt(indentSelect.value, 10));

    const result = lang === 'json' ? processJson(text, mode, indent) : processXml(text, mode, indent);

    if (result.error) {
      showStatus('danger', `❌ Invalid ${lang.toUpperCase()}: ${result.error}`);
      return;
    }

    outputArea.value = result.output;
    copyBtn.disabled = false;
    showStatus('success', `✅ Valid ${lang.toUpperCase()} — ${mode === 'format' ? 'formatted' : 'minified'} (${result.output.length.toLocaleString()} characters).`);
  }

  // --- JSON ---
  function processJson(text, mode, indent) {
    try {
      const parsed = JSON.parse(text);
      return {
        output: mode === 'format' ? JSON.stringify(parsed, null, indent) : JSON.stringify(parsed),
      };
    } catch (err) {
      return { error: describeJsonError(err, text) };
    }
  }

  function describeJsonError(err, text) {
    const match = /at position (\d+)/.exec(err.message);
    if (match) {
      const pos = parseInt(match[1], 10);
      const before = text.slice(0, pos);
      const line = before.split('\n').length;
      const col = pos - before.lastIndexOf('\n');
      return `${err.message} (line ${line}, column ${col})`;
    }
    return err.message;
  }

  // --- XML ---
  function processXml(text, mode, indent) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      // Browsers put a human-readable message inside the parsererror element
      const msg = (parseError.textContent || 'parse error').replace(/\s+/g, ' ').trim();
      return { error: msg };
    }

    // Preserve the XML declaration if present
    const declMatch = /^<\?xml[^?]*\?>/.exec(text.trim());
    const decl = declMatch ? declMatch[0] : '';

    let output;
    if (mode === 'minify') {
      stripWhitespaceNodes(doc.documentElement);
      output = new XMLSerializer().serializeToString(doc.documentElement);
    } else {
      output = prettyXml(doc.documentElement, indent, 0);
    }

    return { output: decl ? decl + '\n' + output : output };
  }

  function stripWhitespaceNodes(node) {
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const child = node.childNodes[i];
      if (child.nodeType === Node.TEXT_NODE && !child.nodeValue.trim()) {
        node.removeChild(child);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        stripWhitespaceNodes(child);
      }
    }
  }

  function prettyXml(node, indent, depth) {
    const pad = indent.repeat(depth);
    const serializer = new XMLSerializer();

    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue.trim();
      return value ? pad + escapeXmlText(value) : '';
    }
    if (node.nodeType === Node.COMMENT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
      return pad + serializer.serializeToString(node);
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return pad + serializer.serializeToString(node);
    }

    const attrs = Array.from(node.attributes || [])
      .map((a) => ` ${a.name}="${escapeXmlAttr(a.value)}"`)
      .join('');
    const children = Array.from(node.childNodes).filter(
      (c) => !(c.nodeType === Node.TEXT_NODE && !c.nodeValue.trim())
    );

    if (children.length === 0) {
      return `${pad}<${node.nodeName}${attrs}/>`;
    }

    // Single text child: keep on one line
    if (children.length === 1 && children[0].nodeType === Node.TEXT_NODE) {
      return `${pad}<${node.nodeName}${attrs}>${escapeXmlText(children[0].nodeValue.trim())}</${node.nodeName}>`;
    }

    const inner = children
      .map((c) => prettyXml(c, indent, depth + 1))
      .filter((s) => s !== '')
      .join('\n');
    return `${pad}<${node.nodeName}${attrs}>\n${inner}\n${pad}</${node.nodeName}>`;
  }

  function escapeXmlText(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeXmlAttr(str) {
    return escapeXmlText(str).replace(/"/g, '&quot;');
  }

  // --- Status helpers ---
  function showStatus(type, message) {
    statusBox.className = `alert alert-${type} mb-4`;
    statusBox.textContent = message;
  }

  function hideStatus() {
    statusBox.className = 'd-none alert mb-4';
    statusBox.textContent = '';
  }
})();
