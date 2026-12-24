/* Productive Feed Guard — product website interactions.
   Vanilla JS only, no dependencies, no network requests. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* ---------- Header state ---------- */
  var header = $('#site-header');
  var onScrollHeader = function () {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  onScrollHeader();
  window.addEventListener('scroll', onScrollHeader, { passive: true });

  /* ---------- Mobile navigation ---------- */
  var navToggle = $('.nav-toggle');
  var mobileNav = $('#mobile-nav');
  var setMobileNav = function (open) {
    if (!navToggle || !mobileNav) return;
    navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    mobileNav.classList.toggle('is-open', open);
  };
  if (navToggle && mobileNav) {
    navToggle.addEventListener('click', function () {
      setMobileNav(navToggle.getAttribute('aria-expanded') !== 'true');
    });
    $$('a', mobileNav).forEach(function (link) {
      link.addEventListener('click', function () { setMobileNav(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mobileNav.classList.contains('is-open')) {
        setMobileNav(false);
        navToggle.focus();
      }
    });
    document.addEventListener('click', function (e) {
      if (!mobileNav.classList.contains('is-open')) return;
      if (navToggle.contains(e.target) || mobileNav.contains(e.target)) return;
      setMobileNav(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 880) setMobileNav(false);
    });
  }

  /* ---------- Scroll reveals ---------- */
  var revealEls = $$('[data-reveal]');
  if (!hasIO || reduceMotion) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        /* Reveal in view, or anything already scrolled past (e.g. after an anchor jump). */
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
          entry.target.classList.add('is-visible');
          revealIO.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { revealIO.observe(el); });
  }

  /* ---------- Active nav link ---------- */
  var navLinks = $$('.nav-desktop a[href^="#"]');
  var navSections = navLinks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
  if (hasIO && navSections.length) {
    var navIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id;
        navLinks.forEach(function (a) {
          a.classList.toggle('is-active', a.getAttribute('href') === '#' + id);
        });
      });
    }, { rootMargin: '-35% 0px -55% 0px', threshold: 0 });
    navSections.forEach(function (sec) { navIO.observe(sec); });
  }

  /* ---------- Before / after preview ---------- */
  var comparePanel = $('#compare-panel');
  var modeBtns = $$('[data-mode-btn]');
  if (comparePanel && modeBtns.length) {
    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode-btn');
        comparePanel.setAttribute('data-mode', mode);
        modeBtns.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });
    });
  }

  /* ---------- Feature explorer tabs ---------- */
  var tabs = $$('.ftab');
  if (tabs.length) {
    var activateTab = function (tab, focusTab) {
      tabs.forEach(function (t) {
        var selected = t === tab;
        t.classList.toggle('is-active', selected);
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.tabIndex = selected ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel) {
          panel.classList.toggle('is-active', selected);
          if (selected) panel.removeAttribute('hidden');
          else panel.setAttribute('hidden', '');
        }
      });
      if (focusTab) tab.focus();
      if (tab.scrollIntoView && window.innerWidth <= 880) {
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    };
    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () { activateTab(tab, false); });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') next = tabs[0];
        else if (e.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          e.preventDefault();
          activateTab(next, true);
        }
      });
    });
  }

  /* ---------- Interactive simulated feed demo ---------- */
  var demoFeed = $('#demo-feed');
  if (demoFeed) {
    var cards = $$('.demo-card', demoFeed);
    var liveEl = $('#demo-live');
    var hiddenEl = $('#demo-hidden');
    var focusTopicsBox = $('#demo-focus-topics');
    var resetBtn = $('#demo-reset');
    var toggles = {
      shorts: $('#demo-shorts'),
      stories: $('#demo-stories'),
      movies: $('#demo-movies'),
      random: $('#demo-random'),
      focus: $('#demo-focus'),
      dryrun: $('#demo-dryrun')
    };
    var focusTopics = ['linux', 'coding', 'design', 'study', 'padhai'];
    var defaults = { shorts: true, stories: true, movies: true, random: true, focus: false, dryrun: false };

    var updateDemo = function () {
      var state = {
        shorts: toggles.shorts && toggles.shorts.checked,
        stories: toggles.stories && toggles.stories.checked,
        movies: toggles.movies && toggles.movies.checked,
        random: toggles.random && toggles.random.checked,
        focus: toggles.focus && toggles.focus.checked,
        dryrun: toggles.dryrun && toggles.dryrun.checked
      };
      var shown = 0;
      var hidden = 0;
      var flagged = 0;

      cards.forEach(function (card) {
        var cat = card.getAttribute('data-cat');
        var tokens = (card.getAttribute('data-focus') || '').split(/\s+/).filter(Boolean);
        var baseReason = card.getAttribute('data-why') || 'Matched a filter';
        var blocked = false;
        var reason = '';

        if (cat !== 'signal' && state[cat]) {
          blocked = true;
          reason = baseReason;
        } else if (state.focus) {
          var matches = tokens.some(function (t) { return focusTopics.indexOf(t) !== -1; });
          if (!matches) {
            blocked = true;
            reason = 'Focus Mode: no focus topic matched';
          }
        }

        var isHidden = blocked && !state.dryrun;
        var isFlagged = blocked && state.dryrun;

        card.classList.toggle('is-hidden', isHidden);
        card.classList.toggle('is-flagged', isFlagged);
        if (isHidden) card.setAttribute('aria-hidden', 'true');
        else card.removeAttribute('aria-hidden');

        var whyEl = $('[data-why-text]', card);
        if (whyEl) whyEl.textContent = reason || baseReason;

        if (isHidden) hidden += 1;
        else shown += 1;
        if (isFlagged) flagged += 1;
      });

      if (focusTopicsBox) {
        if (state.focus) focusTopicsBox.removeAttribute('hidden');
        else focusTopicsBox.setAttribute('hidden', '');
      }

      if (liveEl) {
        if (state.dryrun && flagged > 0) {
          liveEl.textContent = 'Dry-run: ' + flagged + (flagged === 1 ? ' match' : ' matches') + ' outlined, nothing hidden';
        } else {
          liveEl.textContent = shown + ' of ' + cards.length + ' cards shown \u00b7 ' + hidden + ' hidden';
        }
      }
      if (hiddenEl) {
        hiddenEl.textContent = state.dryrun
          ? (flagged > 0 ? flagged + ' outlined \u00b7 dry-run' : 'nothing matched')
          : (hidden > 0 ? hidden + ' hidden by guard' : 'nothing hidden');
      }
    };

    Object.keys(toggles).forEach(function (key) {
      var input = toggles[key];
      if (input) input.addEventListener('change', updateDemo);
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        Object.keys(toggles).forEach(function (key) {
          if (toggles[key]) toggles[key].checked = defaults[key];
        });
        updateDemo();
        resetBtn.classList.remove('is-spinning');
        /* restart the icon spin */
        void resetBtn.offsetWidth;
        if (!reduceMotion) resetBtn.classList.add('is-spinning');
      });
    }

    updateDemo();
  }

  /* ---------- Benchmark bars animate in view ---------- */
  var bench = $('#bench');
  if (bench) {
    if (!hasIO || reduceMotion) {
      bench.classList.add('in-view');
    } else {
      bench.classList.add('animate');
      var benchIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            bench.classList.add('in-view');
            benchIO.disconnect();
          }
        });
      }, { threshold: 0.3 });
      benchIO.observe(bench);
    }
  }

  /* ---------- Subtle magnetic primary buttons (fine pointers only) ---------- */
  var finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (finePointer && !reduceMotion) {
    $$('.btn-primary').forEach(function (btn) {
      btn.addEventListener('pointermove', function (e) {
        var r = btn.getBoundingClientRect();
        var x = ((e.clientX - r.left) / r.width - 0.5) * 6;
        var y = ((e.clientY - r.top) / r.height - 0.5) * 4;
        btn.style.transform = 'translate(' + x.toFixed(2) + 'px,' + (y - 1).toFixed(2) + 'px)';
      });
      btn.addEventListener('pointerleave', function () {
        btn.style.transform = '';
      });
    });
  }

  /* ---------- Gentle hero parallax ---------- */
  var hero = $('.hero');
  var popupWrap = $('.popup-wrap');
  if (hero && popupWrap && !reduceMotion && window.matchMedia('(min-width: 981px)').matches) {
    var heroVisible = true;
    var ticking = false;
    if (hasIO) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
      }, { threshold: 0 }).observe(hero);
    }
    var applyParallax = function () {
      ticking = false;
      if (!heroVisible) return;
      var y = Math.min(window.scrollY * 0.055, 46);
      popupWrap.style.translate = '0 ' + y.toFixed(1) + 'px';
    };
    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(applyParallax);
      }
    }, { passive: true });
  }
})();
