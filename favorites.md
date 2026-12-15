---
layout: default
title: 즐겨찾기
permalink: /favorites/
show_profile: true
---

<header class="page-hero">
  <p class="page-hero-eyebrow">Favorites</p>
  <h1 class="page-hero-title">다시 보고 싶은 글</h1>
  <p class="page-hero-lead">글에서 <img class="ui-icon" src="{{ site.baseurl }}/assets/img/icons/star.png" alt=""> Favorite를 눌러 두면 이 브라우저에 모여요. 나중에 한 번에 다시 읽을 수 있습니다.</p>
</header>

<p id="fav-hint" class="fav-hint">글 페이지의 "<img class="ui-icon" src="{{ site.baseurl }}/assets/img/icons/star.png" alt=""> Favorite" 버튼을 눌러두면 여기 모아서 볼 수 있어요. 이 브라우저에만 저장돼요.</p>
<div id="fav-empty" class="fav-empty" style="display:none;">
  <img class="ui-icon fav-empty-star" src="{{ site.baseurl }}/assets/img/icons/star.png" alt="">
  <p class="fav-empty-title">아직 즐겨찾기가 없어요</p>
  <p class="fav-empty-text">마음에 드는 글에서 <img class="ui-icon" src="{{ site.baseurl }}/assets/img/icons/star.png" alt=""> Favorite를 누르면 이곳에 차곡차곡 쌓입니다.</p>
  <a class="fav-empty-btn" href="{{ site.baseurl }}/">글 둘러보기 →</a>
</div>

<ul id="fav-results" class="result-list"></ul>

<script>
(function () {
  var FAV_KEY = 'yusu-favorites';
  var hint = document.getElementById('fav-hint');
  var empty = document.getElementById('fav-empty');
  var results = document.getElementById('fav-results');

  var favUrls = [];
  try { favUrls = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { favUrls = []; }

  if (favUrls.length === 0) {
    hint.style.display = 'none';
    empty.style.display = 'block';
    return;
  }

  fetch('{{ site.baseurl }}/search.json')
    .then(function (res) { return res.json(); })
    .then(function (posts) {
      var byUrl = {};
      posts.forEach(function (post) { byUrl[post.url] = post; });

      var matched = favUrls
        .map(function (url) { return byUrl[url]; })
        .filter(function (post) { return !!post; });

      if (matched.length === 0) {
        hint.style.display = 'none';
        empty.style.display = 'block';
        return;
      }

      hint.style.display = 'none';
      matched.forEach(function (post) {
        var li = document.createElement('li');
        li.className = 'result-row';

        var top = document.createElement('div');
        top.className = 'result-row-top';

        var a = document.createElement('a');
        a.className = 'result-title';
        a.href = post.url;
        a.textContent = post.title;
        top.appendChild(a);

        var dateSpan = document.createElement('span');
        dateSpan.className = 'result-date';
        dateSpan.textContent = post.date;
        top.appendChild(dateSpan);

        li.appendChild(top);

        if (post.tags && post.tags.length) {
          var tagSpan = document.createElement('div');
          tagSpan.className = 'result-tags';
          tagSpan.textContent = post.tags.join(' · ');
          li.appendChild(tagSpan);
        }

        results.appendChild(li);
      });
    })
    .catch(function () {
      hint.style.display = 'none';
      empty.style.display = 'block';
    });
})();
</script>
