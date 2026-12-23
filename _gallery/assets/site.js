const projects = document.querySelector('#projects');
const links = [...projects.querySelectorAll('a')];
const surprise = document.querySelector('#random');
const views = document.querySelector('.views');

if (links.length) {
  surprise.hidden = views.hidden = false;
  surprise.addEventListener('click', () => {
    links[Math.floor(Math.random() * links.length)].click();
  });
}

function setView(view) {
  projects.classList.toggle('list', view === 'list');
  for (const button of views.children) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  }
}

for (const button of views.children) {
  button.addEventListener('click', () => {
    setView(button.dataset.view);
    try { localStorage.setItem('slop-labs-view', button.dataset.view); } catch {}
  });
}
try { if (localStorage.getItem('slop-labs-view') === 'list') setView('list'); } catch {}
