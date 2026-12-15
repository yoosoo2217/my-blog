---
layout: default
title: Java 학습 커리큘럼
permalink: /java-curriculum/
show_profile: true
---

{% assign java_posts = site.tags['Java'] | sort: "date" %}
{% assign java_first = java_posts | first %}
{% assign java_last = java_posts | last %}
<header class="page-hero">
  <p class="page-hero-eyebrow">Java Curriculum</p>
  <h1 class="page-hero-title">자바, 차곡차곡</h1>
  <p class="page-hero-lead">지금까지 쓴 Java 글을 배운 순서대로 모았어요. 위에서부터 차례로 읽으면 하나로 이어집니다.</p>
  <p class="page-hero-meta">총 {{ java_posts | size }}편 · {{ java_first.date | date: "%Y.%m" }} — {{ java_last.date | date: "%Y.%m" }}</p>
</header>

<ol class="curriculum-list">
{% for post in java_posts %}
  <li class="curriculum-item">
    <span class="curriculum-num">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }}</span>
    <a class="curriculum-title" href="{{ site.baseurl }}{{ post.url }}">{{ post.title }}</a>
    <span class="curriculum-date">{{ post.date | date: "%Y.%m.%d" }}</span>
  </li>
{% endfor %}
</ol>

<p class="page-foot">총 {{ java_posts | size }}편 · 새 글이 올라오면 이 목록에도 자동으로 추가됩니다.</p>
