// Study folders: on click a document comes out of the folder, the cat climbs up behind it,
// reaches over and swats it open. Styles: .flow-doc in _portfolio-skin.scss.
// Hover, focus and "one cat at a time" are plain CSS.
(function () {
	var script = document.currentScript;
	var img = script.src.replace(/js\/flow-folders\.js.*$/, 'img/');
	var CARD = { w: 260, open: 334, cat: 150 }; // px, same as .flow-doc; cat: room for the ears
	var EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
	var busy = false;

	function el(name, parent, tag) {
		var n = document.createElement(tag || 'span');
		n.className = name;
		parent.appendChild(n);
		return n;
	}

	// One post title; `this` is the page it goes on.
	function addRow(title) {
		el('flow-doc-row', this).textContent = title;
	}

	// Plays the document, then calls done(rect of the open document, with the element itself as .doc).
	// done() may return false when the page is being left: the document then stays on screen.
	window.openFlowFolder = function (folder, done) {
		var icon = folder.querySelector('.flow-icon');
		if (!icon.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
		if (busy) { return; }
		busy = true;
		folder.classList.add('is-opening');

		var from = icon.getBoundingClientRect();
		var vw = document.documentElement.clientWidth, vh = window.innerHeight;
		var left = Math.max(12, Math.min(from.left + from.width / 2 - CARD.w / 2, vw - CARD.w - 12));
		var top = Math.max(CARD.cat, Math.min(from.top - 10, vh - CARD.open - 48));

		var doc = document.createElement('div');
		doc.className = 'flow-doc';
		doc.setAttribute('aria-hidden', 'true');
		doc.style.left = left + 'px';
		doc.style.top = top + 'px';
		var card = el('flow-doc-card', doc);
		el('flow-doc-no', card, 'b').textContent = folder.querySelector('.flow-icon b').textContent;
		el('flow-doc-name', card).textContent = folder.querySelector('.flow-folder-name').textContent;
		var page1 = el('flow-doc-page', doc);
		el('flow-doc-q', page1, 'b').textContent = folder.dataset.q;
		var titles = folder.dataset.posts.split('||');
		titles.slice(0, 3).forEach(addRow, page1);
		var page2 = el('flow-doc-page', page1);
		titles.slice(3).forEach(addRow, page2);
		if (folder.dataset.total > titles.length) {
			el('flow-doc-more', page2).textContent = '외 ' + (folder.dataset.total - titles.length) + '편';
		}
		var box = el('flow-doc-box', doc);
		var cat = el('flow-doc-cat', box, 'img');
		var paw = el('flow-doc-paw', doc, 'img');
		cat.src = img + 'cat-paws.webp';
		paw.src = img + 'cat-paw.webp';
		cat.alt = paw.alt = '';
		document.body.appendChild(doc);

		function play(node, frames, delay, ms, easing) {
			return node.animate(frames, { delay: delay, duration: ms, easing: easing || EASE, fill: 'both' });
		}
		// 1. the document slides out of the folder
		play(doc, [
			{ opacity: 0, transform: 'translate(' + (from.left - left) + 'px,' + (from.top - top) + 'px) scale(' + from.width / CARD.w + ')' },
			{ opacity: 1, offset: 0.3 },
			{ opacity: 1, transform: 'none' }
		], 0, 260);
		// 2. the cat climbs up behind it, puts its paws over the edge, leans in for the swat and sits back
		play(cat, [{ transform: 'translateY(104%)' }, { transform: 'none' }], 120, 480, 'cubic-bezier(0.3, 0, 0.2, 1)');
		play(box, [{ clipPath: 'inset(0 -40px 8px)' }, { clipPath: 'inset(0 -40px 0)' }], 400, 100, 'linear');
		play(box, [
			{ transform: 'none', easing: 'cubic-bezier(0.45, 0, 0.3, 1)' },
			{ transform: 'scale(1.22) rotate(-4deg)', offset: 0.45, easing: 'cubic-bezier(0.45, 0, 0.4, 1)' },
			{ transform: 'scale(1.22)' }
		], 480, 800, 'linear');
		// 3. one paw reaches out, swats down and goes back to the edge
		play(paw, [
			{ opacity: 0, transform: 'translate(2px, 0) scale(0.66)' },
			{ opacity: 1, offset: 0.08, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
			{ opacity: 1, transform: 'translate(-4px, -10px) scale(0.95) rotate(8deg)', offset: 0.33, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
			{ opacity: 1, transform: 'translate(0, 18px) scale(1.05) rotate(-6deg)', offset: 0.52, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
			{ opacity: 1, transform: 'translate(-6px, 0) scale(0.7)', offset: 0.9 },
			{ opacity: 0, transform: 'translate(-6px, 0) scale(0.7)' }
		], 520, 680, 'linear');
		// 4. the document unfolds
		play(page1, [{ visibility: 'hidden', transform: 'perspective(600px) rotateX(-92deg)' }, { visibility: 'visible', transform: 'perspective(600px) rotateX(0)' }], 840, 280, 'cubic-bezier(0.3, 0, 0.3, 1)');
		var last = play(page2, [{ visibility: 'hidden', transform: 'perspective(600px) rotateX(-92deg)' }, { visibility: 'visible', transform: 'perspective(600px) rotateX(0)' }], 1000, 300);

		function reset() {
			if (doc.parentNode === document.body) { doc.remove(); } // else done() took it over
			folder.classList.remove('is-opening');
			busy = false;
		}
		last.effect.updateTiming({ endDelay: 180 });
		last.onfinish = function () {
			// Back button: the page may be restored exactly as it was left.
			window.addEventListener('pageshow', function (e) { if (e.persisted) { reset(); } }, { once: true });
			if (done({ left: left, top: top, width: CARD.w, height: CARD.open, doc: doc }) !== false) { reset(); }
		};
	};

	// Have the pictures ready before the first click.
	window.addEventListener('load', function () {
		['cat-paws.webp', 'cat-paw.webp'].forEach(function (n) { new Image().src = img + n; });
	});

	// Home page: the folders are links to the Study Flow page, which handles its own.
	document.addEventListener('click', function (e) {
		var folder = e.target.closest('.flow-folders .flow-folder');
		if (!folder || folder.closest('#flow-desk')) { return; }
		if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) { return; }
		e.preventDefault();
		window.openFlowFolder(folder, function () {
			window.location.href = folder.href;
			return false;
		});
	});
})();
