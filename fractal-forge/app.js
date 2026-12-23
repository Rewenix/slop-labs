const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const preset = $('#preset');
const output = $('output');
const save = $('#save');
let rules, zoom, panX, panY, worker, timer;
let colors = palettes.Nebula;

function render() {
  clearTimeout(timer);
  worker?.terminate();
  save.disabled = true;
  if ($('#rules input:invalid')) {
    output.textContent = 'Check the highlighted values. Use positive weights.';
    return;
  }
  output.textContent = '';
  timer = setTimeout(() => {
    output.textContent = 'Rendering…';
    const ratio = Math.min(2, 1800 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const config = {
      rules, colors, zoom, panX, panY,
      width: Math.round(canvas.clientWidth * ratio),
      height: Math.round(canvas.clientHeight * ratio)
    };
    // Give immediate visual feedback while the larger export is computing.
    let preview = Math.max(config.width, config.height) > 720;
    const frame = preview ? {
      ...config, width: Math.round(config.width / 3), height: Math.round(config.height / 3)
    } : config;
    worker = new Worker('render.js');
    worker.onmessage = ({ data: { pixels, hits, error } }) => {
      if (error) {
        worker.terminate();
        output.textContent = error;
        return;
      }
      const { width, height } = preview ? frame : config;
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
      if (preview) {
        preview = false;
        output.textContent = '';
        worker.postMessage(config);
        return;
      }
      worker.terminate();
      output.textContent = hits ? '' : 'Out of view. Click the zoom percentage to reset.';
      save.disabled = !hits;
    };
    worker.onerror = () => {
      worker.terminate();
      output.textContent = 'Could not render. Reload to try again.';
    };
    worker.postMessage(frame);
  }, 65);
}

function showRules(openIndex = 0) {
  $('#rules').replaceChildren();
  rules.forEach((rule, i) => {
    const details = document.createElement('details');
    details.open = i === openIndex;
    const summary = document.createElement('summary');
    summary.textContent = 'Rule ' + (i + 1);
    summary.style.setProperty('--color', '#' + colors[i % colors.length]);
    const grid = document.createElement('div');
    grid.className = 'grid';
    ['a', 'b', 'tx', 'c', 'd', 'ty', 'Weight'].forEach((name, j) => {
      const label = document.createElement('label');
      label.textContent = name;
      const input = document.createElement('input');
      input.type = 'number';
      input.required = true;
      input.max = j === 6 ? '100000' : '1000';
      input.value = rule[j];
      // Nudge by hundredths, or use the finer precision of a typed value.
      function setPrecision() {
        const digits = (input.value.split('.')[1] || '').length;
        input.step = /e/i.test(input.value) ? 'any' : '1e-' + Math.max(j === 6 ? 0 : 2, digits);
        input.min = j === 6 ? (input.step === 'any' ? '1e-8' : input.step) : '-1000';
      }
      setPrecision();
      input.oninput = () => {
        setPrecision();
        preset.value = 'Custom';
        if (input.validity.valid) rule[j] = input.valueAsNumber;
        render();
      };
      label.append(input);
      grid.append(label);
    });
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.disabled = rules.length <= 2;
    remove.title = remove.disabled ? 'Keep at least two rules' : 'Remove this rule';
    remove.onclick = () => {
      rules.splice(i, 1);
      custom(Math.min(rules.length - 1, i));
    };
    grid.append(remove);
    details.append(summary, grid);
    $('#rules').append(details);
  });
}

function setZoom(next) {
  const previous = zoom || 1;
  zoom = Math.max(.25, Math.min(10, next));
  panX *= zoom / previous;
  panY *= zoom / previous;
  $('#fit').textContent = Math.round(100 * zoom) + '%';
  $('#less').disabled = zoom === .25;
  $('#more').disabled = zoom === 10;
  render();
}

function fit() {
  panX = panY = 0;
  setZoom(1);
}

function custom(index) {
  preset.value = 'Custom';
  showRules(index);
  fit();
}

$('#add').onclick = () => {
  rules.push([.33, .1, .6, -.1, .33, .45, 1]);
  custom(rules.length - 1);
  $('#rules details:last-child').scrollIntoView({block:'nearest'});
};
$('#help').onclick = () => $('dialog').showModal();

for (const name of Object.keys(presets)) preset.add(new Option(name));
const customOption = new Option('Custom');
customOption.disabled = true;
preset.add(customOption);
preset.onchange = () => {
  rules = presets[preset.value].map(r => r.slice());
  showRules();
  fit();
};

for (const [name, palette] of Object.entries(palettes)) {
  const button = document.createElement('button');
  button.title = name;
  button.setAttribute('aria-label', name);
  button.setAttribute('aria-pressed', palette === colors);
  button.style.background = 'linear-gradient(120deg, #' + palette.slice(0, 3).join(', #') + ')';
  button.onclick = () => {
    $('#palettes [aria-pressed=true]').setAttribute('aria-pressed', false);
    button.setAttribute('aria-pressed', true);
    colors = palette;
    document.querySelectorAll('summary').forEach((summary, i) => {
      summary.style.setProperty('--color', '#' + colors[i % colors.length]);
    });
    render();
  };
  $('#palettes').append(button);
}

$('#shuffle').onclick = () => {
  // A contracting spiral with two smaller, mirrored satellites.
  const round = value => Math.round(value * 1000) / 1000;
  function spiral(radius, angle, offset, weight) {
    const a = round(Math.cos(angle) * radius), b = round(Math.sin(angle) * radius);
    return [a, -b, offset, b, a, 0, weight];
  }
  const theta = Math.random() * Math.PI;
  const radius = .28 + Math.random() * .15;
  rules = [
    spiral(.69 + Math.random() * .18, .24 + Math.random() * 1.15, 0, 5),
    spiral(radius, theta, 1, 1),
    spiral(radius, theta, -1, 1)
  ];
  custom(0);
};

$('#more').onclick = () => setZoom(zoom * 1.25);
$('#less').onclick = () => setZoom(zoom / 1.25);
$('#fit').onclick = fit;

let drag;
canvas.onpointerdown = event => {
  canvas.setPointerCapture(event.pointerId);
  drag = event;
};
canvas.onpointermove = event => {
  if (drag?.pointerId !== event.pointerId) return;
  const x = event.clientX - drag.clientX, y = event.clientY - drag.clientY;
  canvas.style.transform = 'translate(' + x + 'px,' + y + 'px)';
};
canvas.onpointerup = event => {
  if (drag?.pointerId !== event.pointerId) return;
  panX += (event.clientX - drag.clientX) / canvas.clientWidth;
  panY += (event.clientY - drag.clientY) / canvas.clientHeight;
  drag = null;
  canvas.style.transform = '';
  render();
};
canvas.onpointercancel = () => {
  drag = null;
  canvas.style.transform = '';
};

save.onclick = () => {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = 'fractal-forge-' + preset.value + '.png';
  link.click();
};

preset.onchange();
new ResizeObserver(render).observe(canvas);
