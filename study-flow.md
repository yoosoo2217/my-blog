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
  <h1 class="page-hero-title">배운 것을 순서대로 다시 맞추기</h1>
  <p class="page-hero-lead">흩어진 글을 쓴 날짜가 아니라 이해하기 쉬운 순서로 모았어요. 블록 하나가 글 한 편이고, 여기서 눌러 읽은 글은 검게 채워집니다.</p>
</header>

<div class="flow-map" aria-hidden="true">
  <div class="flow-map-head"><span>C:\STUDY 조각 모음</span><span class="flow-legend"><i></i> 안 읽음 <i class="is-read"></i> 읽음</span></div>
  {% for stage in site.data.study_flow %}
  <div class="flow-row">
    <span class="flow-row-name">{{ stage.name }}</span>
    <span class="flow-cells">{% for slug in stage.posts %}{% assign post = site.posts | where: "slug", slug | first %}{% if post %}<a class="flow-cell" tabindex="-1" href="{{ site.baseurl }}{{ post.url }}" title="{{ post.title | escape }}"></a>{% endif %}{% endfor %}</span>
  </div>
  {% endfor %}
</div>

<div class="flow-stages">
{% for stage in site.data.study_flow %}
<details class="flow-stage"{% if forloop.first %} open{% endif %}>
  <summary><span class="flow-stage-num">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }}</span><span class="flow-stage-text"><b>{{ stage.name }}</b><span>{{ stage.q }}</span></span><span class="flow-stage-count">{{ stage.posts | size }}편</span></summary>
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
  <summary><span class="flow-stage-num">+</span><span class="flow-stage-text"><b>아직 순서를 정하지 않은 글</b></span></summary>
  <ol class="curriculum-list">{{ flow_rest }}</ol>
</details>
{% endif %}
</div>
