// ===== TCM APP =====
(function () {
  'use strict';

  const DATA = window.TCM_DATA;
  const IMG_BASE = 'images/';

  // ===== State =====
  const state = {
    currentTab: 'video',   // 当前板块: video / nizhu / tianji / yian
    currentPage: 'home',
    currentBookId: null,   // 当前选中的书
    currentChapterIdx: 0,  // 当前章索引
    currentJieIdx: 0,      // 当前小节索引
    currentPageIdx: 0,     // 当前内容页索引
    fontSize: 16,
    searchKeyword: '',
    globalSearchKeyword: '',
  };

  // ===== 四大板块定义 =====
  const TABS = [
    { key: 'video', label: '视频版教材', icon: 'book', books: [
        { id: 'shanghan', name: '伤寒论教材', display: '伤寒论' },
        { id: 'shennong', name: '神农本草经教材', display: '神农本草经' },
        { id: 'jinkui', name: '金匮要略教材', display: '金匮要略' },
        { id: 'huangdi', name: '黄帝内经教材', display: '黄帝内经上册' },
    ]},
    { key: 'nizhu', label: '倪注版教材', icon: 'book', books: [
        { id: 'nizhu', name: '倪注伤寒论教材', display: '倪注伤寒论' },
        { id: 'nizhu_shennong', name: '倪注神农本草经教材', display: '倪注神农本草经' },
        { id: 'nizhu_jinkui', name: '倪海厦注解《金匮要略》教材', display: '倪海厦注解《金匮要略》' },
    ]},
    { key: 'tianji', label: '天纪', icon: 'taiji', books: [
        { id: 'nizhu_tianji', name: '倪海厦天纪·人间道教材', display: '倪海厦天纪·人间道' },
    ]},
    { key: 'yian', label: '医案', icon: 'pencil', books: [], empty: true },
  ];

  // 取当前板块
  function getCurrentTab() {
    return TABS.find(t => t.key === state.currentTab) || TABS[0];
  }

  // ===== 工具 =====
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function escapeReg(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // 智能合并短行为自然段落：PDF提取的文本常被分行截断，
  // 这里把不完整的短行拼接起来，只在句末标点处分段，提升可读性。
  function splitSmartParagraphs(text) {
    // 方剂框HTML整体作为一个段落返回
    if (text.trim().startsWith('<div class="formula-box">')) {
      return [text.trim()];
    }
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const paragraphs = [];
    let buf = '';
    for (const line of lines) {
      buf += line;
      // 句末标点结束一个句子/段落
      if (/[。！？；」』」」）」』：:]$/.test(line)) {
        paragraphs.push(buf);
        buf = '';
      }
      // 长行(>45字)即使无标点也视为一段结束，避免单段过长
      else if (buf.length > 45 && /[，、]/.test(line.slice(-2, -1))) {
        paragraphs.push(buf);
        buf = '';
      }
    }
    if (buf) paragraphs.push(buf);
    return paragraphs;
  }

  // 找书
  function getBook(id) {
    return DATA.books.find(b => b.id === id) || null;
  }
  function getBookByName(name) {
    return DATA.books.find(b => b.name === name) || null;
  }

  // ===== 路由 =====
  // 页面层级顺序：home -> jie -> content

  // 切换页面并写入浏览器历史
  function switchPage(page) {
    state.currentPage = page;
    $$('.page').forEach(p => p.classList.remove('active'));
    const target = $(`.page[data-page="${page}"]`);
    if (target) target.classList.add('active');
    const scroll = target && target.querySelector('.scrollable');
    if (scroll) scroll.scrollTop = 0;
    try { history.pushState({ page }, ''); } catch (e) {}
  }

  // 纯显示切换（不写入历史，供 popstate 回退时使用）
  function showPage(page) {
    state.currentPage = page;
    $$('.page').forEach(p => p.classList.remove('active'));
    const target = $(`.page[data-page="${page}"]`);
    if (target) target.classList.add('active');
    const scroll = target && target.querySelector('.scrollable');
    if (scroll) scroll.scrollTop = 0;
  }

  // 手机系统返回键 / 浏览器后退手势 / 返回按钮 共用回退逻辑
  function goBack() {
    if (state.currentPage === 'search') {
      // 从搜索页回到首页（保留当前板块）
      state.currentPage = 'home';
      showPage('home');
    } else if (state.currentPage === 'content') {
      // 回到来源页（搜索页或章节列表页）
      if (state.contentFrom === 'search') {
        state.currentPage = 'search';
        showPage('search');
      } else {
        state.currentPage = 'jie';
        showPage('jie');
      }
    } else if (state.currentPage === 'jie') {
      // 回到首页
      state.currentPage = 'home';
      showPage('home');
    }
    // 在 home 时无需处理
  }

  // 手机系统返回键 / 浏览器后退手势处理
  window.addEventListener('popstate', function (e) {
    goBack();
  });

  // ===== 板块切换 =====
  function switchTab(key) {
    state.currentTab = key;
    // 高亮对应 tab
    $$('.tab').forEach(x => x.classList.toggle('tab-active', x.dataset.tab === key));

    if (key === 'search') {
      // 进入全局搜索页
      showPage('search');
      setTimeout(() => $('#global-search').focus(), 50);
      return;
    }

    // 无论当前在哪个页面，切换板块都回到板块列表页（home）
    $('#home-search').value = '';
    state.searchKeyword = '';
    updateClearBtn();
    $('#search-results').style.display = 'none';
    $('#book-sections-container').style.display = '';
    showPage('home');
    renderHome();
  }

  // ===== 板块列表页渲染 =====
  function renderHome() {
    const tab = getCurrentTab();
    $('#board-title').textContent = tab.label;
    const container = $('#book-sections-container');
    container.innerHTML = '';

    // 医案空板块
    if (tab.empty) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'empty-board';
      emptyBox.innerHTML = `
        <div class="empty-board-icon">✏️</div>
        <div class="empty-board-title">暂无医案</div>
        <div class="empty-board-desc">医案板块即将上线，敬请期待。</div>
      `;
      container.appendChild(emptyBox);
      return;
    }

    tab.books.forEach(book => {
      const realBook = getBook(book.id);
      const hasData = !!realBook;
      const section = document.createElement('div');
      section.className = 'book-section';

      const header = document.createElement('div');
      header.className = 'section-header';
      header.innerHTML = `
        <span class="section-bar"></span>
        <span class="section-title">${book.name}</span>
        ${hasData ? '<a class="section-link">查看列表 ›</a>' : ''}
      `;
      section.appendChild(header);

      if (hasData) {
        // 默认展示前若干个章节按钮
        const grid = document.createElement('div');
        grid.className = 'chapter-grid';
        const showCount = Math.min(9, realBook.chapters.length);
        // 带章节索引，用于点击后定位到对应章节
        function makeBtn(ch, idx) {
          const btn = document.createElement('div');
          btn.className = 'chapter-btn';
          btn.textContent = shortChapterTitle(ch.title);
          btn.title = ch.title;
          btn.addEventListener('click', () => {
            state.currentBookId = realBook.id;
            state.currentChapterIdx = idx;
            state.currentJieIdx = 0;
            openJieList();
          });
          return btn;
        }
        for (let i = 0; i < showCount; i++) {
          grid.appendChild(makeBtn(realBook.chapters[i], i));
        }
        // 如果章节多，加"更多"按钮 -> 就地展开全部章节
        if (realBook.chapters.length > showCount) {
          const more = document.createElement('div');
          more.className = 'chapter-btn chapter-btn-more';
          more.textContent = `查看全部 ${realBook.chapters.length} 章 ›`;
          more.addEventListener('click', () => toggleExpand(section, realBook, grid, makeBtn, more));
          grid.appendChild(more);
        }
        section.appendChild(grid);

        const link = header.querySelector('.section-link');
        link.addEventListener('click', () => toggleExpand(section, realBook, grid, makeBtn, grid.querySelector('.chapter-btn-more')));
      } else {
        // 无数据教材
        const grid = document.createElement('div');
        grid.className = 'chapter-grid';
        for (let i = 0; i < 6; i++) {
          const btn = document.createElement('div');
          btn.className = 'chapter-btn disabled';
          btn.textContent = '待更新';
          grid.appendChild(btn);
        }
        section.appendChild(grid);
      }
      container.appendChild(section);
    });
  }

  function shortChapterTitle(title) {
    // 去掉 "第X章 " 或 "壹、" 之类前缀，但保留主体
    let t = title;
    t = t.replace(/^第[一二三四五六七八九十百千]+章/, '');
    t = t.replace(/^[壹贰叁肆伍]、/, '');
    return t || title;
  }

  // 主页：就地展开/收起某本书的全部章节，方便挑选
  function toggleExpand(section, realBook, baseGrid, makeBtn, moreBtn) {
    const existing = section.querySelector('.chapter-grid-expanded');
    // 若已展开则收起
    if (existing) {
      existing.remove();
      baseGrid.style.display = '';
      if (moreBtn) {
        moreBtn.textContent = `查看全部 ${realBook.chapters.length} 章 ›`;
        moreBtn.style.display = '';
      }
      const link = section.querySelector('.section-link');
      if (link) link.textContent = '查看列表 ›';
      return;
    }
    // 否则展开：隐藏前9个，显示全部章节
    baseGrid.style.display = 'none';
    if (moreBtn) moreBtn.style.display = 'none';
    const link = section.querySelector('.section-link');
    if (link) link.textContent = '收起列表 ‹';

    const expanded = document.createElement('div');
    expanded.className = 'chapter-grid chapter-grid-expanded';
    realBook.chapters.forEach((ch, idx) => {
      expanded.appendChild(makeBtn(ch, idx));
    });
    // 底部"收起"按钮
    const close = document.createElement('div');
    close.className = 'chapter-btn chapter-btn-more';
    close.textContent = '收起 ‹';
    close.addEventListener('click', () => {
      expanded.remove();
      baseGrid.style.display = '';
      if (moreBtn) {
        moreBtn.style.display = '';
        moreBtn.textContent = `查看全部 ${realBook.chapters.length} 章 ›`;
      }
      if (link) link.textContent = '查看列表 ›';
    });
    expanded.appendChild(close);
    section.appendChild(expanded);
  }

  // ===== 章节列表页 =====
  function openJieList() {
    switchPage('jie', { push: true });
    const book = getBook(state.currentBookId);
    if (!book) return;
    const chapter = book.chapters[state.currentChapterIdx];

    $('#jie-title').textContent = book.name + '文字稿';

    // 顶 tabs：横向滚动显示该书所有章节，点任意一个直接跳转
    const tabs = $('#top-tabs');
    tabs.innerHTML = '';
    const total = book.chapters.length;
    for (let i = 0; i < total; i++) {
      const t = document.createElement('div');
      t.className = 'top-tab' + (i === state.currentChapterIdx ? ' active' : '');
      t.innerHTML = `<span style="white-space:nowrap">${escapeHtml(shortChapterTitle(book.chapters[i].title))}</span>`;
      t.addEventListener('click', () => {
        if (i === state.currentChapterIdx) return;
        state.currentChapterIdx = i;
        state.currentJieIdx = 0;
        openJieList();
      });
      tabs.appendChild(t);
    }
    setTimeout(() => {
      const activeTab = tabs.querySelector('.top-tab.active');
      if (activeTab) activeTab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, 30);

    // 列表
    const list = $('#jie-list');
    list.innerHTML = '';
    chapter.children.forEach((jie, j) => {
      const card = document.createElement('div');
      card.className = 'jie-card';
      const jieTitle = jie.jie_title === chapter.title ? chapter.title : jie.jie_title;
      card.innerHTML = `
        <div class="jie-card-head">
          <span class="jie-card-pian" title="${escapeHtml(chapter.title)}">${escapeHtml(shortChapterTitle(chapter.title))}</span>
        </div>
        <div class="jie-card-title">${escapeHtml(jieTitle)}</div>
        <div class="jie-card-snippet">${escapeHtml(jie.snippet || '　')}</div>
        <div class="jie-card-meta">
          <span class="jie-card-tag">${escapeHtml(book.name)}文字稿</span>
          <span class="jie-card-pos">${jie.page_count} 页</span>
        </div>
      `;
      card.addEventListener('click', () => {
        state.currentJieIdx = j;
        state.currentPageIdx = 0;
        state.contentFrom = 'jie';
        openContent();
      });
      list.appendChild(card);
    });
  }

  // ===== 内容详情页 =====
  function openContent() {
    renderPageContent();
    updateNavButtons();
    switchPage('content', { push: true });
  }

  function renderPageContent() {
    const book = getBook(state.currentBookId);
    if (!book) return;
    const chapter = book.chapters[state.currentChapterIdx];
    const jie = chapter.children[state.currentJieIdx];
    const pageText = jie.pages[state.currentPageIdx] || '';
    const article = $('#article');

    let titleText = jie.jie_title === chapter.title ? chapter.title : jie.jie_title;
    let html = `<h1 class="article-title">${escapeHtml(titleText)}</h1>`;

    // 面包屑
    if (jie.jie_title !== chapter.title) {
      html = `
        <h1 class="article-title">${escapeHtml(shortChapterTitle(chapter.title))}</h1>
        <div class="article-breadcrumb">
          <span class="crumb">${escapeHtml(shortChapterTitle(chapter.title))}</span>
          <span class="crumb">${escapeHtml(jie.jie_title)}</span>
        </div>
      `;
    }

    // 图片（第0页，支持字符串路径或对象格式）
    if (state.currentPageIdx === 0 && jie.images && jie.images.length > 0) {
      jie.images.forEach(img => {
        const src = typeof img === 'string' ? img : (IMG_BASE + img.name);
        html += `<img class="article-image" src="${escapeHtml(src)}" alt="${escapeHtml(jie.jie_title || '')}">`;
      });
    }

    // 段落
    const paragraphs = splitSmartParagraphs(pageText);
    html += '<div class="article-content">';
    paragraphs.forEach(p => {
      if (p.trim().startsWith('<div class="formula-box">')) {
        html += p.trim();
      } else {
        html += `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`;
      }
    });
    html += '</div>';

    // 页码
    if (jie.pages.length > 1) {
      html += `<div class="article-page-indicator">— 第 ${state.currentPageIdx + 1} / ${jie.pages.length} 页 —</div>`;
    }
    article.innerHTML = html;
    article.style.fontSize = state.fontSize + 'px';
  }

  function updateNavButtons() {
    const book = getBook(state.currentBookId);
    if (!book) return;
    const chapter = book.chapters[state.currentChapterIdx];
    const jie = chapter.children[state.currentJieIdx];
    const prev = $('#btn-prev');
    const next = $('#btn-next');

    const hasPrev = state.currentPageIdx > 0 || state.currentJieIdx > 0 || state.currentChapterIdx > 0;
    const hasNext = state.currentPageIdx < jie.pages.length - 1 || state.currentJieIdx < chapter.children.length - 1 || state.currentChapterIdx < book.chapters.length - 1;
    prev.classList.toggle('disabled', !hasPrev);
    next.classList.toggle('disabled', !hasNext);
  }

  function goPrev() {
    const book = getBook(state.currentBookId);
    if (!book) return;
    const chapter = book.chapters[state.currentChapterIdx];
    const jie = chapter.children[state.currentJieIdx];
    if (state.currentPageIdx > 0) {
      state.currentPageIdx--;
    } else if (state.currentJieIdx > 0) {
      state.currentJieIdx--;
      state.currentPageIdx = book.chapters[state.currentChapterIdx].children[state.currentJieIdx].pages.length - 1;
    } else if (state.currentChapterIdx > 0) {
      state.currentChapterIdx--;
      const nc = book.chapters[state.currentChapterIdx];
      state.currentJieIdx = nc.children.length - 1;
      state.currentPageIdx = nc.children[state.currentJieIdx].pages.length - 1;
    } else return;
    afterNavigate();
  }

  function goNext() {
    const book = getBook(state.currentBookId);
    if (!book) return;
    const chapter = book.chapters[state.currentChapterIdx];
    const jie = chapter.children[state.currentJieIdx];
    if (state.currentPageIdx < jie.pages.length - 1) {
      state.currentPageIdx++;
    } else if (state.currentJieIdx < chapter.children.length - 1) {
      state.currentJieIdx++;
      state.currentPageIdx = 0;
    } else if (state.currentChapterIdx < book.chapters.length - 1) {
      state.currentChapterIdx++;
      state.currentJieIdx = 0;
      state.currentPageIdx = 0;
    } else return;
    afterNavigate();
  }

  function afterNavigate() {
    renderPageContent();
    updateNavButtons();
    const scroll = $('.page-content .scrollable');
    if (scroll) scroll.scrollTop = 0;
  }

  // ===== 搜索 =====
  let searchDebounce;
  function onSearchInput() {
    const val = $('#home-search').value.trim();
    state.searchKeyword = val;
    updateClearBtn();
    clearTimeout(searchDebounce);
    if (!val) {
      $('#search-results').style.display = 'none';
      $('#book-sections-container').style.display = '';
      return;
    }
    searchDebounce = setTimeout(() => runSearch(val), 180);
  }

  // 全局搜索输入
  let globalSearchDebounce;
  function onGlobalSearchInput() {
    const val = $('#global-search').value.trim();
    state.globalSearchKeyword = val;
    updateGlobalClearBtn();
    clearTimeout(globalSearchDebounce);
    if (!val) {
      $('#global-search-results').style.display = 'none';
      $('#global-search-results-list').innerHTML = '';
      $('#global-search-hint').style.display = '';
      return;
    }
    globalSearchDebounce = setTimeout(() => runGlobalSearch(val), 180);
  }

  function updateGlobalClearBtn() {
    const btn = $('#global-search-clear');
    btn.style.display = state.globalSearchKeyword ? 'flex' : 'none';
  }

  function updateClearBtn() {
    const btn = $('#search-clear');
    btn.style.display = state.searchKeyword ? 'flex' : 'none';
  }

  function runSearch(keyword) {
    const kw = keyword.toLowerCase();
    const tab = getCurrentTab();
    // 收集所有命中，按书分组（只搜当前板块的书）
    const byBook = {};
    tab.books.forEach(bookMeta => {
      const book = getBook(bookMeta.id);
      if (!book) return;
      collectBookHits(book, kw, byBook);
    });
    renderSearchResults(byBook, keyword, kw);
  }

  // 全局搜索：搜索全部教材
  function runGlobalSearch(keyword) {
    const kw = keyword.toLowerCase();
    const byBook = {};
    DATA.books.forEach(book => {
      collectBookHits(book, kw, byBook);
    });
    renderGlobalSearchResults(byBook, keyword, kw);
  }

  // 收集单本书的命中
  function collectBookHits(book, kw, byBook) {
    const bookHits = [];
    book.chapters.forEach((chapter, ci) => {
      chapter.children.forEach((jie, ji) => {
        const fullText = jie.pages.join('\n\n');
        const lower = fullText.toLowerCase();
        let idx = lower.indexOf(kw);
        if (idx < 0) return;
        const start = Math.max(0, idx - 40);
        const end = Math.min(fullText.length, idx + kw.length + 80);
        let snippet = fullText.substring(start, end).replace(/\s+/g, ' ').trim();
        if (start > 0) snippet = '…' + snippet;
        if (end < fullText.length) snippet = snippet + '…';
        bookHits.push({ chapter, ci, jie, ji, snippet, idx });
      });
    });
    if (bookHits.length > 0) {
      byBook[book.id] = { book, hits: bookHits };
    }
  }

  function renderSearchResults(byBook, keyword, kw) {
    renderHitGroups(byBook, keyword, kw, $('#search-results-list'), $('#search-count'));
    $('#search-results').style.display = '';
    $('#book-sections-container').style.display = 'none';
  }

  // 全局搜索结果渲染到搜索页
  function renderGlobalSearchResults(byBook, keyword, kw) {
    renderHitGroups(byBook, keyword, kw, $('#global-search-results-list'), $('#global-search-count'));
    $('#global-search-results').style.display = '';
    $('#global-search-hint').style.display = 'none';
  }

  function renderHitGroups(byBook, keyword, kw, list, countEl) {
    list.innerHTML = '';
    const ids = Object.keys(byBook);
    if (ids.length === 0) {
      list.innerHTML = `<div style="padding:60px 16px;text-align:center;color:#9ca3af;">没有找到相关内容</div>`;
    } else {
      ids.forEach((bookId, bi) => {
        const { book, hits } = byBook[bookId];
        // 计算每本书的展开状态（默认展开第一本）
        const expanded = bi === 0;
        const group = document.createElement('div');
        group.className = 'search-group';

        // 分组头：书名 + 命中数，点击展开/折叠
        const head = document.createElement('div');
        head.className = 'search-group-head';
        head.innerHTML = `
          <div class="search-group-left">
            <span class="search-group-arrow">${expanded ? '▾' : '▸'}</span>
            <span class="search-group-name">${escapeHtml(book.name)}</span>
          </div>
          <span class="search-group-count">${hits.length} 处</span>
        `;

        // 分组体：该书下的命中条目
        const body = document.createElement('div');
        body.className = 'search-group-body' + (expanded ? ' open' : '');
        hits.forEach(r => {
          // 计算所在页
          let pos = 0;
          let pageIdx = 0;
          for (let p = 0; p < r.jie.pages.length; p++) {
            if (r.idx < pos + r.jie.pages[p].length + 2) {
              pageIdx = p;
              break;
            }
            pos += r.jie.pages[p].length + 2;
          }
          const item = document.createElement('div');
          item.className = 'search-item';
          item.innerHTML = `
            <div class="search-item-title">${escapeHtml(shortChapterTitle(r.chapter.title))} · ${escapeHtml(r.jie.jie_title)}</div>
            <div class="search-item-bread">${escapeHtml(book.name)} · ${escapeHtml(r.chapter.title)} · 第${pageIdx+1}页</div>
            <div class="search-item-snippet">${highlight(r.snippet, keyword)}</div>
          `;
          item.addEventListener('click', () => {
            state.currentBookId = book.id;
            state.currentChapterIdx = r.ci;
            state.currentJieIdx = r.ji;
            state.currentPageIdx = pageIdx;
            state.contentFrom = 'search';
            openContent();
          });
          body.appendChild(item);
        });

        // 头部点击切换展开/折叠
        head.addEventListener('click', () => {
          const isOpen = body.classList.contains('open');
          body.classList.toggle('open', !isOpen);
          head.querySelector('.search-group-arrow').textContent = isOpen ? '▸' : '▾';
        });

        group.appendChild(head);
        group.appendChild(body);
        list.appendChild(group);
      });
    }

    countEl.textContent = `共 ${ids.length} 本书、${Object.keys(byBook).reduce((s,k)=>s+byBook[k].hits.length,0)} 处命中`;
  }

  function highlight(text, kw) {
    const safe = escapeHtml(text);
    const re = new RegExp(`(${escapeReg(kw)})`, 'gi');
    return safe.replace(re, '<mark>$1</mark>');
  }

  // ===== 字号 =====
  function fontUp() {
    state.fontSize = Math.min(26, state.fontSize + 1);
    $('#article').style.fontSize = state.fontSize + 'px';
  }
  function fontDown() {
    state.fontSize = Math.max(12, state.fontSize - 1);
    $('#article').style.fontSize = state.fontSize + 'px';
  }

  // ===== Toast =====
  function showToast(msg) {
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,.78);color:#fff;padding:8px 18px;border-radius:6px;font-size:14px;z-index:9999;';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1500);
  }

  // ===== 事件 =====
  function bind() {
    $$('[data-back]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault();
      goBack();
    }));

    $('#home-search').addEventListener('input', onSearchInput);
    $('#search-clear').addEventListener('click', () => {
      $('#home-search').value = '';
      state.searchKeyword = '';
      updateClearBtn();
      onSearchInput();
      $('#home-search').focus();
    });

    // 全局搜索页
    $('#global-search').addEventListener('input', onGlobalSearchInput);
    $('#global-search-clear').addEventListener('click', () => {
      $('#global-search').value = '';
      state.globalSearchKeyword = '';
      updateGlobalClearBtn();
      onGlobalSearchInput();
      $('#global-search').focus();
    });

    $('#btn-prev').addEventListener('click', goPrev);
    $('#btn-next').addEventListener('click', goNext);
    $('#btn-font-up').addEventListener('click', fontUp);
    $('#btn-font-down').addEventListener('click', fontDown);
    $('#btn-fav').addEventListener('click', e => {
      const path = $('#btn-fav svg path');
      if (path.getAttribute('fill') === 'currentColor') {
        path.setAttribute('fill', 'none');
      } else {
        path.setAttribute('fill', 'currentColor');
        showToast('已收藏');
      }
    });

    $$('.tab').forEach(t => t.addEventListener('click', e => {
      e.preventDefault();
      switchTab(t.dataset.tab);
    }));
  }

  // ===== 启动 =====
  document.addEventListener('DOMContentLoaded', () => {
    // 建立历史锚点
    try { history.replaceState({ page: 'home' }, ''); } catch (e) {}

    bind();

    // 测试用：URL参数
    const p = new URLSearchParams(location.search).get('p');
    const urlTab = new URLSearchParams(location.search).get('tab');
    const urlBook = new URLSearchParams(location.search).get('book');

    // 指定初始板块
    if (urlTab && TABS.some(t => t.key === urlTab)) {
      state.currentTab = urlTab;
    }

    renderHome();

    if (p === 'jie' || p === 'content' || p === 'test') {
      // 指定书
      if (urlBook) {
        const b = getBookByName(decodeURIComponent(urlBook)) || getBook(urlBook);
        if (b) {
          state.currentBookId = b.id;
          const ci = parseInt(new URLSearchParams(location.search).get('ch') || '0');
          const ji = parseInt(new URLSearchParams(location.search).get('jie') || '0');
          state.currentChapterIdx = ci;
          state.currentJieIdx = ji;
          state.currentPageIdx = 0;
        }
      }
      if (p === 'jie') setTimeout(() => openJieList(), 50);
      else if (p === 'content' || p === 'test') setTimeout(() => openContent(), 50);
    } else if (p === 'search') {
      const q = new URLSearchParams(location.search).get('q') || '阴阳';
      setTimeout(() => {
        $('#home-search').value = q;
        state.searchKeyword = q;
        updateClearBtn();
        runSearch(q);
      }, 80);
    }
  });

})();
