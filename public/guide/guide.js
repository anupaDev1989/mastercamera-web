(function () {
  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.classList.add('js');

  // Cards pop up as they scroll into view
  if ('IntersectionObserver' in window && !reduceMotion) {
    root.classList.add('anim');
    var revealObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          revealObs.unobserve(e.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    document.querySelectorAll('main .gcard, main figure.shot, main .table-wrap').forEach(function (el) {
      el.classList.add('reveal');
      revealObs.observe(el);
    });
  }

  // Opening scenes: the same four the app shows on first launch
  var scenes = window.GuideScenes;
  var INTRO = [
    ['intro-stacks', 'One job, one stack.', "Every photo goes straight into its job's stack, never your personal camera roll.", 'Photos fly from a camera into three job folders'],
    ['intro-proof', 'Proof on every shot.', 'Date, place, level and your own job details are stamped on as you shoot.', 'A photo of a damp wall is stamped with the date, address and job number'],
    ['intro-search', 'Find any photo in seconds.', 'Search the words inside photos, tags, places or the map.', 'Typing invoice finds the one matching photo'],
    ['intro-replicate', 'Re-shoot it exactly.', 'Line up a new photo with an old one, then show the before and after side by side.', 'A new photo is lined up with an old one, then both are shown side by side']
  ];
  var intro = document.getElementById('intro');
  if (scenes && intro) {
    var stage = intro.querySelector('.scene');
    var dots = document.getElementById('intro-dots');
    var next = document.getElementById('intro-next');
    var at = 0;
    var go = function (i) {
      at = i;
      stage.setAttribute('data-scene', INTRO[i][0]);
      stage.setAttribute('aria-label', INTRO[i][3]);
      scenes.show(stage, INTRO[i][0]);
      document.getElementById('intro-title').textContent = INTRO[i][1];
      document.getElementById('intro-text').textContent = INTRO[i][2];
      next.textContent = i === INTRO.length - 1 ? 'Start again' : 'Next';
      Array.prototype.forEach.call(dots.children, function (d, n) { d.setAttribute('aria-current', n === i ? 'true' : 'false'); });
    };
    INTRO.forEach(function (s, i) {
      var d = document.createElement('button');
      d.type = 'button';
      d.setAttribute('aria-label', (i + 1) + ' of ' + INTRO.length + ': ' + s[1]);
      d.setAttribute('aria-current', i ? 'false' : 'true');
      d.addEventListener('click', function () { go(i); });
      dots.appendChild(d);
    });
    next.addEventListener('click', function () { go((at + 1) % INTRO.length); });
  }

  // Let people stop the moving pictures
  var toggle = document.getElementById('motion-toggle');
  if (scenes && toggle) {
    var label = function () { toggle.textContent = scenes.isPaused() ? 'Play animations' : 'Pause animations'; };
    toggle.hidden = false;
    label();
    toggle.addEventListener('click', function () { scenes.setPaused(!scenes.isPaused()); label(); });
  }

  // Highlight the section you're reading in the contents bar
  var tocBar = document.querySelector('.toc .wrap');
  var links = {};
  document.querySelectorAll('.toc a[href^="#"]').forEach(function (a) {
    links[a.getAttribute('href').slice(1)] = a;
  });
  var current = null;
  function setActive(id) {
    if (id === current || !links[id]) return;
    if (current && links[current]) links[current].classList.remove('is-active');
    current = id;
    var a = links[id];
    a.classList.add('is-active');
    if (tocBar) {
      var target = a.offsetLeft - (tocBar.clientWidth - a.offsetWidth) / 2;
      tocBar.scrollTo({ left: target, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }
  if ('IntersectionObserver' in window) {
    var sectionObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) setActive(e.target.id);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('section.doc[id]').forEach(function (s) { sectionObs.observe(s); });
  }

  // Tap a screenshot to see it larger
  var box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Enlarged screenshot');
  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '×';
  var big = document.createElement('img');
  big.alt = '';
  var cap = document.createElement('p');
  box.appendChild(closeBtn);
  box.appendChild(big);
  box.appendChild(cap);
  document.body.appendChild(box);

  var lastFocus = null;
  function openBox(img) {
    lastFocus = img;
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    var fc = img.closest('figure') && img.closest('figure').querySelector('figcaption');
    cap.textContent = fc ? fc.textContent : '';
    box.classList.add('is-open');
    document.body.classList.add('no-scroll');
    closeBtn.focus();
  }
  function closeBox() {
    if (!box.classList.contains('is-open')) return;
    box.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    if (lastFocus) lastFocus.focus();
  }

  document.querySelectorAll('figure.shot .shot-img').forEach(function (img) {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.addEventListener('click', function () { openBox(img); });
    img.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBox(img); }
    });
  });
  box.addEventListener('click', closeBox);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeBox();
  });
})();
