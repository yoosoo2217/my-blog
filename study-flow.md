---
layout: default
title: 학습 흐름
permalink: /study-flow/
show_profile: true
---

{% assign flow_slugs = "" | split: "" %}
{% for stage in site.data.study_flow %}{% assign flow_slugs = flow_slugs | concat: stage.posts %}{% endfor %}
<header class="page-hero">
  <p class="page-hero-eyebrow">Study Flow</p>
  <h1 class="page-hero-title">폴더를 하나씩 열어 보세요</h1>
  <p class="page-hero-lead">글 {{ flow_slugs | size }}편을 이해하기 쉬운 순서로 폴더 {{ site.data.study_flow | size }}개에 나눠 담았어요. 01번부터 차례로 읽으면 하나로 이어집니다.</p>
</header>

<div class="flow-desk" id="flow-desk">
<nav class="flow-folders" aria-label="학습 단계">
{% for stage in site.data.study_flow %}
  <a class="flow-folder" href="#stage-{{ forloop.index }}"><span class="flow-icon"><i></i><b>{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }}</b></span><span class="flow-folder-name">{{ stage.name }}</span><span class="flow-folder-count">{{ stage.posts | size }}편</span></a>
{% endfor %}
</nav>
{% for stage in site.data.study_flow %}
{% assign prev_no = forloop.index | minus: 1 %}{% assign next_no = forloop.index | plus: 1 %}{% assign prev_i = forloop.index | minus: 2 %}
<section class="flow-win" id="stage-{{ forloop.index }}">
  <h2 class="flow-win-title" tabindex="-1">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }} {{ stage.name }}</h2>
  <div class="flow-win-body">
    <p class="flow-win-q">{{ stage.q }}</p>
    <ol class="flow-posts">
    {% for slug in stage.posts %}{% assign post = site.posts | where: "slug", slug | first %}{% if post %}
      <li><span>{{ forloop.index }}</span><a href="{{ site.baseurl }}{{ post.url }}">{{ post.title }}</a></li>
    {% endif %}{% endfor %}
    </ol>
  </div>
  <div class="flow-win-foot">{% unless forloop.first %}<a href="#stage-{{ prev_no }}">← {{ site.data.study_flow[prev_i].name }}</a>{% endunless %}{% unless forloop.last %}<a class="flow-next" href="#stage-{{ next_no }}">다음 폴더: {{ site.data.study_flow[forloop.index].name }} →</a>{% endunless %}</div>
</section>
{% endfor %}
{% capture flow_rest %}{% for post in site.posts %}{% if post.category == "Study" %}{% unless flow_slugs contains post.slug %}<li><a href="{{ site.baseurl }}{{ post.url }}">{{ post.title }}</a></li>{% endunless %}{% endif %}{% endfor %}{% endcapture %}
{% if flow_rest != "" %}
<section class="flow-win is-open">
  <h2 class="flow-win-title">아직 순서를 정하지 않은 글</h2>
  <div class="flow-win-body"><ul class="flow-posts">{{ flow_rest }}</ul></div>
</section>
{% endif %}
</div>
<script src="{{ site.baseurl }}/assets/js/study-flow.js"></script>
