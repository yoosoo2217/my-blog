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
  <h1 class="page-hero-title">흩어진 공부를 조각 모음 하다</h1>
  <p class="page-hero-lead">흩어진 글을 이해하기 쉬운 순서로 모았어요. 여기서 눌러 읽은 글에는 불이 켜집니다.</p>
</header>

<section class="flow-map" id="flow-map" aria-label="조각 모음 지도">
  <div class="flow-top">
    <div class="flow-status"><span class="flow-path">C:\STUDY · {{ flow_slugs | size }} blocks · {{ site.data.study_flow | size }} clusters</span><span class="flow-say">이해하는 순서로 정리 완료</span></div>
    <span class="flow-pct" aria-hidden="true">100%</span>
  </div>
  <div class="flow-bar" aria-hidden="true"><i></i></div>
  <div class="flow-field" aria-hidden="true">
  {% for stage in site.data.study_flow %}
    <div class="flow-row flow-p{{ forloop.index }}" data-name="{{ stage.name }}"><a class="flow-row-name" tabindex="-1" href="#stage-{{ forloop.index }}">{{ stage.name }}</a><span class="flow-cells">{% for slug in stage.posts %}{% assign post = site.posts | where: "slug", slug | first %}{% if post %}<a class="flow-cell" tabindex="-1" href="{{ site.baseurl }}{{ post.url }}" data-title="{{ post.title | escape }}"></a>{% endif %}{% endfor %}</span></div>
  {% endfor %}
  </div>
  <div class="flow-bottom">
    <span class="flow-info" aria-hidden="true">블록 하나가 글 한 편이에요. 누르면 열립니다.</span>
    <span class="flow-buttons"><button type="button" data-flow="scattered" aria-pressed="false">흩뜨리기</button><button type="button" data-flow="sorted" aria-pressed="true">조각 모음</button></span>
  </div>
</section>
<script src="{{ site.baseurl }}/assets/js/study-flow.js"></script>

<div class="flow-stages">
{% for stage in site.data.study_flow %}
<details class="flow-stage" id="stage-{{ forloop.index }}"{% if forloop.first %} open{% endif %}>
  <summary><span class="flow-swatch flow-p{{ forloop.index }}" aria-hidden="true"></span><span class="flow-stage-text"><span class="flow-stage-name">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }} · {{ stage.name }}</span><b>{{ stage.q }}</b></span><span class="flow-stage-count">{{ stage.posts | size }}편</span></summary>
  <ol class="curriculum-list">
  {% for slug in stage.posts %}{% assign post = site.posts | where: "slug", slug | first %}{% if post %}
    <li class="curriculum-item"><span class="curriculum-num">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }}</span><a class="curriculum-title" href="{{ site.baseurl }}{{ post.url }}">{{ post.title }}</a></li>
  {% endif %}{% endfor %}
  </ol>
</details>
{% endfor %}
{% capture flow_rest %}{% for post in site.posts %}{% if post.category == "Study" %}{% unless flow_slugs contains post.slug %}<li class="curriculum-item"><a class="curriculum-title" href="{{ site.baseurl }}{{ post.url }}">{{ post.title }}</a></li>{% endunless %}{% endif %}{% endfor %}{% endcapture %}
{% if flow_rest != "" %}
<details class="flow-stage" open>
  <summary><span class="flow-swatch" aria-hidden="true"></span><span class="flow-stage-text"><b>아직 순서를 정하지 않은 글</b></span></summary>
  <ol class="curriculum-list">{{ flow_rest }}</ol>
</details>
{% endif %}
</div>
