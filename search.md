---
layout: default
title: 검색
permalink: /search/
show_profile: true
---

<header class="page-hero">
  <p class="page-hero-eyebrow">Search</p>
  <h1 class="page-hero-title">무엇을 찾고 있나요?</h1>
  <p class="page-hero-lead">제목, 태그, 본문에서 한 번에 찾아요. 단어를 띄어 쓰면 모두 포함된 글만 골라 줍니다.</p>
</header>

<div class="search-box">
  <label class="cy-sr" for="search-input">검색어</label>
  <input type="text" id="search-input" placeholder="제목, 태그, 본문에서 검색..." autocomplete="off">
  <span class="search-box-icon" aria-hidden="true">⌕</span>
</div>

<p id="search-hint" class="search-hint">제목, 태그, 본문 내용을 검색해요. 단어를 띄어 쓰면 모두 포함된 글만 찾아요.</p>
<p id="search-count" class="search-count" style="display:none;"></p>
<p id="search-empty" class="search-empty" style="display:none;">검색 결과가 없어요. 다른 단어로 다시 찾아보세요.</p>

<div class="search-tags" id="search-tags">
  <span class="search-tags-label">태그로 찾기</span>
  {% assign search_tags = site.tags | sort %}
  {% for tag in search_tags %}
  <a href="{{ site.baseurl }}/tag/{% if tag[0] == 'Next.js' %}nextjs{% else %}{{ tag[0] | slugify }}{% endif %}/">{{ tag[0] }} <span>{{ tag[1] | size }}</span></a>
  {% endfor %}
</div>

<ul id="search-results" class="result-list"></ul>

<script>
(function () {
  var input = document.getElementById('search-input');
  var results = document.getElementById('search-results');
  var empty = document.getElementById('search-empty');
  var hint = document.getElementById('search-hint');
  var count = document.getElementById('search-count');
  var tagShortcuts = document.getElementById('search-tags');
  var data = [];

  fetch('{{ site.baseurl }}/search.json')
    .then(function (res) { return res.json(); })
    .then(function (json) { data = json; })
    .catch(function () { data = []; });

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function escRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Escapes the text, then wraps every search term in <mark>.
  function highlight(text, terms) {
    var safe = esc(text);
    if (!terms.length) { return safe; }
    var re = new RegExp('(' + terms.map(function (t) { return escRe(esc(t)); }).join('|') + ')', 'gi');
    return safe.replace(re, '<mark>$1</mark>');
  }

  // ~40 characters either side of the earliest match in the body text.
  function snippet(content, terms) {
    var lower = content.toLowerCase();
    var at = -1;
    for (var i = 0; i < terms.length; i++) {
      var p = lower.indexOf(terms[i]);
      if (p !== -1 && (at === -1 || p < at)) { at = p; }
    }
    if (at === -1) { return ''; }
    var start = Math.max(0, at - 40);
    var end = Math.min(content.length, at + 80);
    return (start > 0 ? '… ' : '') + content.slice(start, end) + (end < content.length ? ' …' : '');
  }

  function render(list, terms) {
    results.innerHTML = '';
    list.forEach(function (item) {
      var post = item.post;
      var li = document.createElement('li');
      li.className = 'result-row';

      var top = document.createElement('div');
      top.className = 'result-row-top';

      var a = document.createElement('a');
      a.className = 'result-title';
      a.href = post.url;
      a.innerHTML = highlight(post.title, terms);
      top.appendChild(a);

      var dateSpan = document.createElement('span');
      dateSpan.className = 'result-date';
      dateSpan.textContent = post.date;
      top.appendChild(dateSpan);

      li.appendChild(top);

      if (post.tags && post.tags.length) {
        var tagSpan = document.createElement('div');
        tagSpan.className = 'result-tags';
        tagSpan.innerHTML = highlight(post.tags.join(' · '), terms);
        li.appendChild(tagSpan);
      }

      var snip = snippet(post.content, terms);
      if (snip) {
        var s = document.createElement('div');
        s.className = 'search-snippet';
        s.innerHTML = highlight(snip, terms);
        li.appendChild(s);
      }

      results.appendChild(li);
    });
  }

  input.addEventListener('input', function () {
    var q = input.value.trim().toLowerCase();

    if (!q) {
      results.innerHTML = '';
      empty.style.display = 'none';
      count.style.display = 'none';
      hint.style.display = 'block';
      if (tagShortcuts) { tagShortcuts.style.display = 'flex'; }
      return;
    }

    hint.style.display = 'none';
    if (tagShortcuts) { tagShortcuts.style.display = 'none'; }
    var terms = q.split(/\s+/);

    var matches = [];
    data.forEach(function (post) {
      var title = post.title.toLowerCase();
      var tags = (post.tags || []).join(' ').toLowerCase();
      var content = post.content.toLowerCase();
      var inTitle = 0;
      for (var i = 0; i < terms.length; i++) {
        var t = terms[i];
        var hitTitle = title.indexOf(t) !== -1;
        if (!hitTitle && tags.indexOf(t) === -1 && content.indexOf(t) === -1) { return; }
        if (hitTitle) { inTitle++; }
      }
      matches.push({ post: post, score: inTitle });
    });

    // Posts whose title matches come first; otherwise keep newest-first order.
    matches.sort(function (a, b) { return b.score - a.score; });

    empty.style.display = matches.length === 0 ? 'block' : 'none';
    count.style.display = matches.length === 0 ? 'none' : 'block';
    count.textContent = matches.length + '개의 글을 찾았어요';
    render(matches, terms);
  });
})();
</script>
