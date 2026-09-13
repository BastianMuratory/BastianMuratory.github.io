// Projects page — renders the summary cards and the tag filter.
// A card links to its canvas page when one exists; otherwise it stays
// flat and says so, so nothing ever leads to a 404.

document.addEventListener('DOMContentLoaded', function () {
  var filterContainer = document.getElementById('feature-filters');
  var filterCollapse = document.getElementById('filterCollapse');
  var filterToggleText = document.getElementById('filter-toggle-text');
  var containersByType = {
    professional: document.getElementById('professional-projects'),
    personal: document.getElementById('personal-projects'),
    academic: document.getElementById('academic-projects')
  };
  var selectedFilters = new Set();

  if (filterCollapse) {
    filterCollapse.addEventListener('show.bs.collapse', function () {
      if (filterToggleText) filterToggleText.textContent = 'Hide Filters';
    });
    filterCollapse.addEventListener('hide.bs.collapse', function () {
      if (filterToggleText) filterToggleText.textContent = 'Show Filters';
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function prettyTag(tag) {
    return tag.split('-')
      .map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); })
      .join(' ');
  }

  function techChips(project) {
    var list = project.tech && project.tech.length
      ? project.tech
      : (project.tags || '').split(',').map(function (t) { return prettyTag(t.trim()); });
    return list.filter(Boolean)
      .map(function (t) { return '<span class="tech-chip">' + esc(t) + '</span>'; })
      .join('');
  }

  function media(project) {
    if (project.image) {
      return '<div class="project-card__media">' +
        '<img src="' + esc(project.image) + '" alt="' + esc(project.title) + '" loading="lazy">' +
        '<span class="project-card__period">' + esc(project.period) + '</span>' +
        '</div>';
    }
    return '<div class="project-card__media project-card__media--empty">✎' +
      '<span class="project-card__period">' + esc(project.period) + '</span>' +
      '</div>';
  }

  function createProjectCard(project) {
    var hasPage = !!project.page;
    var tag = hasPage ? 'a' : 'div';
    var card = document.createElement(tag);

    card.className = 'project-card js-project' + (hasPage ? '' : ' project-card--soon');
    card.setAttribute('data-tags', project.tags || '');
    card.setAttribute('data-type', project.type);
    if (hasPage) {
      card.href = project.page;
      card.setAttribute('aria-label', 'Open the ' + project.title + ' project page');
    }

    card.innerHTML =
      media(project) +
      '<div class="project-card__body">' +
        '<h3 class="project-card__title">' + esc(project.title) + '</h3>' +
        '<p class="project-card__desc">' + esc(project.description) + '</p>' +
        '<div class="project-card__tech">' + techChips(project) + '</div>' +
        '<div class="project-card__cta">' +
          (hasPage ? 'Explore the canvas <span>→</span>' : 'Write-up coming soon') +
        '</div>' +
      '</div>';

    return card;
  }

  function renderProjectsByType() {
    Object.keys(containersByType).forEach(function (type) {
      var container = containersByType[type];
      if (!container) return;
      container.innerHTML = '';
      var items = projectsData.filter(function (p) { return p.type === type; });
      if (!items.length) {
        container.innerHTML = '<p class="project-empty">Nothing here yet.</p>';
        return;
      }
      items.forEach(function (project) {
        container.appendChild(createProjectCard(project));
      });
    });
  }

  renderProjectsByType();

  // ---- filter buttons, built from the tags actually in use ----
  var allTags = new Set();
  projectsData.forEach(function (project) {
    (project.tags || '').split(',').forEach(function (tag) {
      if (tag.trim()) allTags.add(tag.trim());
    });
  });

  Array.from(allTags).sort().forEach(function (tag) {
    var btn = document.createElement('button');
    btn.className = 'btn btn-outline-secondary btn-sm';
    btn.type = 'button';
    btn.setAttribute('data-filter', tag);
    btn.textContent = prettyTag(tag);
    btn.addEventListener('click', function () { toggleFilter(tag, btn); });
    filterContainer.appendChild(btn);
  });

  var allBtn = filterContainer.querySelector('button[data-filter="all"]');
  if (allBtn) {
    allBtn.addEventListener('click', function () {
      selectedFilters.clear();
      filterContainer.querySelectorAll('button').forEach(function (b) {
        b.classList.remove('active');
      });
      allBtn.classList.add('active');
      applyFilters();
    });
  }

  function toggleFilter(tag, btn) {
    if (selectedFilters.has(tag)) {
      selectedFilters.delete(tag);
      btn.classList.remove('active');
    } else {
      selectedFilters.add(tag);
      btn.classList.add('active');
    }
    if (allBtn) allBtn.classList.toggle('active', selectedFilters.size === 0);
    applyFilters();
  }

  function applyFilters() {
    document.querySelectorAll('.js-project').forEach(function (card) {
      if (!selectedFilters.size) {
        card.style.display = '';
        return;
      }
      var cardTags = new Set((card.getAttribute('data-tags') || '')
        .split(',').map(function (t) { return t.trim(); }));
      var hit = Array.from(selectedFilters).some(function (f) { return cardTags.has(f); });
      card.style.display = hit ? '' : 'none';
    });

    // hide a whole section when the filter emptied it
    Object.keys(containersByType).forEach(function (type) {
      var container = containersByType[type];
      if (!container) return;
      var visible = Array.from(container.querySelectorAll('.js-project'))
        .some(function (c) { return c.style.display !== 'none'; });
      var section = container.closest('section');
      if (section) section.style.display = visible ? '' : 'none';
    });
  }
});
