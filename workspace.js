(() => {
  const playground = document.querySelector('#playground');
  const tabs = [...document.querySelectorAll('#workspace-tabs [role="tab"]')];
  const field = document.querySelector('#tab-field');
  const build = document.querySelector('#tab-build');
  const consoleBody = document.querySelector('#console-body');
  const buildPanel = document.querySelector('#panel-build');
  const viewPanel = document.querySelector('#panel-view');
  const dock = document.querySelector('#build-dock');
  const picker = document.querySelector('#workspace-layout');
  const layoutOptions = document.querySelector('#layout-options');
  const wide = matchMedia('(min-width: 1050px)');
  const storageKey = 'vortex-lab.layout.v1';
  let activeTab = field;

  function selectTab(selected) {
    activeTab = selected;
    for (const tab of tabs) {
      const active = tab === selected;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute('aria-selected', String(active));
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      panel.hidden = !active && (tab !== build || dock.hidden);
    }
    consoleBody.scrollTop = 0;
  }

  function updateLayout() {
    const split = wide.matches && picker.value === 'split';
    const focus = document.activeElement;
    const inBuild = buildPanel.contains(focus);
    playground.dataset.layout = split ? 'split' : 'inspector';
    dock.hidden = !split;
    build.hidden = split;
    layoutOptions.hidden = !wide.matches;
    if (split) {
      if (buildPanel.parentNode !== dock) dock.append(buildPanel);
      buildPanel.setAttribute('role', 'group');
      buildPanel.setAttribute('aria-labelledby', 'build-heading');
    } else {
      if (buildPanel.parentNode !== consoleBody) consoleBody.insertBefore(buildPanel, viewPanel);
      buildPanel.setAttribute('role', 'tabpanel');
      buildPanel.setAttribute('aria-labelledby', 'tab-build');
    }
    selectTab(split && activeTab === build ? field : !split && inBuild ? build : activeTab);
    if (inBuild && focus !== document.activeElement) focus.focus({ preventScroll: true });
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const visible = tabs.filter(button => !button.hidden);
      const index = visible.indexOf(tab);
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const next = event.key === 'Home' ? visible[0] : event.key === 'End' ? visible.at(-1)
        : visible[(index + step + visible.length) % visible.length];
      selectTab(next);
      next.focus();
    });
  }

  try {
    if (localStorage.getItem(storageKey) === 'split') picker.value = 'split';
  } catch { /* Layout works without storage. */ }
  picker.addEventListener('change', () => {
    try { localStorage.setItem(storageKey, picker.value); }
    catch { /* Layout works without storage. */ }
    updateLayout();
  });
  wide.addEventListener('change', updateLayout);
  updateLayout();
})();
