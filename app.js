/**
 * ICAF Quiz - Esame Agente Immobiliare
 * Single-page app con quiz a risposta multipla e flashcard orali.
 * Logica Leitner per ripetizione spaziata.
 */

(function () {
  'use strict';

  // === CONSTANTS ===

  var STORAGE_KEY = 'icaf-quiz-progress';

  var AREA_LABELS = {
    'diritto-civile': 'Diritto Civile',
    'commerciale': 'Commerciale',
    'catasto-estimo': 'Catasto ed Estimo',
    'urbanistica-edilizia': 'Urbanistica ed Edilizia',
    'fiscalita': "Fiscalita'",
    'professionale': 'Professionale',
    'condominio': 'Condominio',
    'strumenti-pagamento': 'Strumenti di Pagamento'
  };

  // Leitner weights
  var WEIGHT_UNSEEN = 4;
  var WEIGHT_WRONG = 3;
  var WEIGHT_UNCERTAIN = 2;
  var WEIGHT_LEARNING = 1;    // correct 1-2 times
  var WEIGHT_ACQUIRED = 0.3;  // correct 3+ times

  // === STATE ===

  var allQuestions = [];
  var progress = {};
  var currentSession = {
    questions: [],
    index: 0,
    type: null,    // 'quiz' o 'flashcard'
    answered: false
  };

  // === DOM REFS ===

  var $views = {};
  var $els = {};

  function initDomRefs() {
    ['loading', 'home', 'quiz', 'flashcard', 'stats'].forEach(function (id) {
      $views[id] = document.getElementById(id);
    });

    $els = {
      // Home
      areaFilter: document.getElementById('area-filter'),
      statusFilter: document.getElementById('status-filter'),
      totalProgressText: document.getElementById('total-progress-text'),
      totalProgressBar: document.getElementById('total-progress-bar'),
      areaProgressList: document.getElementById('area-progress-list'),
      weakAreasList: document.getElementById('weak-areas-list'),
      weakAreas: document.getElementById('weak-areas'),
      btnStartQuiz: document.getElementById('btn-start-quiz'),
      btnStartFlashcard: document.getElementById('btn-start-flashcard'),
      // Quiz
      quizCounter: document.getElementById('quiz-counter'),
      quizAreaBadge: document.getElementById('quiz-area-badge'),
      quizQuestionText: document.getElementById('quiz-question-text'),
      quizOptions: document.getElementById('quiz-options'),
      quizExplanation: document.getElementById('quiz-explanation'),
      btnQuizNext: document.getElementById('btn-quiz-next'),
      btnQuizBack: document.getElementById('btn-quiz-back'),
      // Flashcard
      flashcardCounter: document.getElementById('flashcard-counter'),
      flashcardAreaBadge: document.getElementById('flashcard-area-badge'),
      flashcardQuestionText: document.getElementById('flashcard-question-text'),
      flashcardAnswer: document.getElementById('flashcard-answer'),
      btnShowAnswer: document.getElementById('btn-show-answer'),
      selfAssess: document.getElementById('self-assess'),
      btnFlashcardNext: document.getElementById('btn-flashcard-next'),
      btnFlashcardBack: document.getElementById('btn-flashcard-back'),
      // Stats
      statsAccuracy: document.getElementById('stats-accuracy'),
      statsSeen: document.getElementById('stats-seen'),
      statsAreas: document.getElementById('stats-areas'),
      btnStatsBack: document.getElementById('btn-stats-back'),
      btnReset: document.getElementById('btn-reset')
    };
  }

  // === PERSISTENCE ===

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        progress = JSON.parse(raw);
      }
    } catch (e) {
      progress = {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (e) {
      // Silently fail — localStorage pieno o non disponibile
    }
  }

  function getQuestionProgress(id) {
    if (!progress[id]) {
      progress[id] = {
        status: 'unseen',
        streak: 0,
        lastSeen: null,
        total: 0,
        correct: 0
      };
    }
    return progress[id];
  }

  function recordAnswer(id, result) {
    // result: 'correct', 'wrong', 'uncertain'
    var p = getQuestionProgress(id);
    p.total++;
    p.lastSeen = new Date().toISOString().slice(0, 10);

    if (result === 'correct') {
      p.correct++;
      p.streak++;
      p.status = 'correct';
    } else if (result === 'wrong') {
      p.streak = 0;
      p.status = 'wrong';
    } else if (result === 'uncertain') {
      p.streak = 0;
      p.status = 'uncertain';
    }

    saveProgress();
  }

  // === LEITNER WEIGHTED SELECTION ===

  function getWeight(id) {
    var p = progress[id];
    if (!p || p.status === 'unseen') return WEIGHT_UNSEEN;
    if (p.status === 'wrong') return WEIGHT_WRONG;
    if (p.status === 'uncertain') return WEIGHT_UNCERTAIN;
    if (p.status === 'correct') {
      return p.streak >= 3 ? WEIGHT_ACQUIRED : WEIGHT_LEARNING;
    }
    return WEIGHT_UNSEEN;
  }

  function weightedShuffle(questions) {
    // Assegna peso a ogni domanda, poi seleziona con probabilita' pesata
    var weighted = questions.map(function (q) {
      return { question: q, weight: getWeight(q.id) };
    });

    var result = [];
    var pool = weighted.slice();

    while (pool.length > 0) {
      var totalWeight = 0;
      for (var i = 0; i < pool.length; i++) {
        totalWeight += pool[i].weight;
      }

      if (totalWeight === 0) {
        // Tutte peso 0 — shuffle casuale dei rimanenti
        for (var j = pool.length - 1; j > 0; j--) {
          var k = Math.floor(Math.random() * (j + 1));
          var temp = pool[j];
          pool[j] = pool[k];
          pool[k] = temp;
        }
        for (var m = 0; m < pool.length; m++) {
          result.push(pool[m].question);
        }
        break;
      }

      var rand = Math.random() * totalWeight;
      var cumulative = 0;
      for (var idx = 0; idx < pool.length; idx++) {
        cumulative += pool[idx].weight;
        if (rand <= cumulative) {
          result.push(pool[idx].question);
          pool.splice(idx, 1);
          break;
        }
      }
    }

    return result;
  }

  // === FILTERING ===

  function getFilteredQuestions(type) {
    var area = $els.areaFilter.value;
    var status = $els.statusFilter.value;

    var filtered = allQuestions.filter(function (q) {
      // Filtra per tipo (quiz/flashcard)
      if (type && q.type !== type) return false;
      // Filtra per area
      if (area !== 'all' && q.area !== area) return false;
      // Filtra per stato
      if (status !== 'all') {
        var p = getQuestionProgress(q.id);
        if (status === 'unseen' && p.status !== 'unseen') return false;
        if (status === 'wrong' && p.status !== 'wrong') return false;
        if (status === 'uncertain' && p.status !== 'uncertain') return false;
      }
      return true;
    });

    return filtered;
  }

  // === ROUTING ===

  function showView(viewName) {
    Object.keys($views).forEach(function (key) {
      $views[key].classList.remove('active');
    });
    if ($views[viewName]) {
      $views[viewName].classList.add('active');
    }
  }

  function navigate(hash) {
    if (!hash || hash === '#' || hash === '#home') {
      showView('home');
      updateDashboard();
    } else if (hash === '#quiz') {
      startSession('quiz');
    } else if (hash === '#flashcard') {
      startSession('flashcard');
    } else if (hash === '#stats') {
      showView('stats');
      updateStats();
    } else {
      showView('home');
      updateDashboard();
    }
  }

  function handleHashChange() {
    navigate(window.location.hash);
  }

  // === DASHBOARD ===

  function updateDashboard() {
    // Progresso totale
    var total = allQuestions.length;
    var seen = 0;
    allQuestions.forEach(function (q) {
      var p = getQuestionProgress(q.id);
      if (p.status !== 'unseen') seen++;
    });
    $els.totalProgressText.textContent = seen + '/' + total;
    $els.totalProgressBar.style.width = total > 0 ? ((seen / total) * 100) + '%' : '0%';

    // Progresso per area
    var areas = getAreaStats();
    var areaHtml = '';
    var areaKeys = Object.keys(areas);
    areaKeys.sort(function (a, b) {
      var la = AREA_LABELS[a] || a;
      var lb = AREA_LABELS[b] || b;
      return la.localeCompare(lb);
    });

    areaKeys.forEach(function (areaKey) {
      var stats = areas[areaKey];
      var pct = stats.total > 0 ? Math.round((stats.seen / stats.total) * 100) : 0;
      var label = AREA_LABELS[areaKey] || areaKey;
      areaHtml += '<div class="area-progress-item">' +
        '<div class="progress-label"><span>' + escapeHtml(label) + '</span><span>' + stats.seen + '/' + stats.total + '</span></div>' +
        '<div class="progress-bar"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    });
    $els.areaProgressList.innerHTML = areaHtml;

    // Punti deboli — 3 aree con accuracy piu' bassa (con almeno 1 domanda vista)
    var weakAreas = [];
    areaKeys.forEach(function (areaKey) {
      var stats = areas[areaKey];
      if (stats.seen > 0) {
        var accuracy = stats.totalAnswered > 0 ? stats.correctCount / stats.totalAnswered : 0;
        weakAreas.push({
          key: areaKey,
          accuracy: accuracy,
          label: AREA_LABELS[areaKey] || areaKey
        });
      }
    });
    weakAreas.sort(function (a, b) { return a.accuracy - b.accuracy; });
    weakAreas = weakAreas.slice(0, 3);

    if (weakAreas.length > 0) {
      $els.weakAreas.classList.remove('hidden');
      var weakHtml = '';
      weakAreas.forEach(function (wa) {
        var pct = Math.round(wa.accuracy * 100);
        weakHtml += '<div class="weak-area-item">' +
          '<span>' + escapeHtml(wa.label) + '</span>' +
          '<span class="weak-pct">' + pct + '%</span>' +
          '</div>';
      });
      $els.weakAreasList.innerHTML = weakHtml;
    } else {
      $els.weakAreas.classList.add('hidden');
    }

    // Popola filtro aree (solo se vuoto)
    if ($els.areaFilter.options.length <= 1) {
      populateAreaFilter();
    }
  }

  function getAreaStats() {
    var areas = {};
    allQuestions.forEach(function (q) {
      if (!areas[q.area]) {
        areas[q.area] = { total: 0, seen: 0, correctCount: 0, totalAnswered: 0 };
      }
      areas[q.area].total++;
      var p = getQuestionProgress(q.id);
      if (p.status !== 'unseen') {
        areas[q.area].seen++;
      }
      if (p.total > 0) {
        areas[q.area].totalAnswered += p.total;
        areas[q.area].correctCount += p.correct;
      }
    });
    return areas;
  }

  function populateAreaFilter() {
    var areas = {};
    allQuestions.forEach(function (q) {
      areas[q.area] = true;
    });
    var keys = Object.keys(areas).sort(function (a, b) {
      var la = AREA_LABELS[a] || a;
      var lb = AREA_LABELS[b] || b;
      return la.localeCompare(lb);
    });

    // Mantieni la selezione corrente
    var currentValue = $els.areaFilter.value;
    $els.areaFilter.innerHTML = '<option value="all">Tutte le aree</option>';
    keys.forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key;
      opt.textContent = AREA_LABELS[key] || key;
      $els.areaFilter.appendChild(opt);
    });
    $els.areaFilter.value = currentValue || 'all';
  }

  // === QUIZ SESSION ===

  function startSession(type) {
    var questionType = type;
    // Se type e' 'flashcard' ma non ci sono flashcard, prendi tutte
    var filtered = getFilteredQuestions(questionType);

    // Se non ci sono domande del tipo specifico, prova con tutti i tipi
    if (filtered.length === 0) {
      filtered = getFilteredQuestions(null);
    }

    if (filtered.length === 0) {
      alert('Nessuna domanda trovata con i filtri selezionati.');
      window.location.hash = '#home';
      return;
    }

    var ordered = weightedShuffle(filtered);

    currentSession = {
      questions: ordered,
      index: 0,
      type: type,
      answered: false
    };

    showView(type);

    if (type === 'quiz') {
      renderQuizQuestion();
    } else {
      renderFlashcardQuestion();
    }
  }

  // === QUIZ RENDERING ===

  function renderQuizQuestion() {
    var q = currentSession.questions[currentSession.index];
    currentSession.answered = false;

    $els.quizCounter.textContent = 'Domanda ' + (currentSession.index + 1) + ' di ' + currentSession.questions.length;
    $els.quizAreaBadge.textContent = AREA_LABELS[q.area] || q.area;
    $els.quizQuestionText.textContent = q.text;
    $els.quizExplanation.classList.add('hidden');
    $els.btnQuizNext.classList.add('hidden');

    // Render opzioni
    var optionsHtml = '';
    q.options.forEach(function (opt, idx) {
      optionsHtml += '<button class="option-btn" data-index="' + idx + '">' + escapeHtml(opt) + '</button>';
    });
    $els.quizOptions.innerHTML = optionsHtml;

    // Aggiungi listener
    var optBtns = $els.quizOptions.querySelectorAll('.option-btn');
    optBtns.forEach(function (btn) {
      btn.addEventListener('click', handleQuizAnswer);
    });
  }

  function handleQuizAnswer(e) {
    if (currentSession.answered) return;
    currentSession.answered = true;

    var q = currentSession.questions[currentSession.index];
    var selected = parseInt(e.target.getAttribute('data-index'), 10);
    var isCorrect = selected === q.correct;

    // Disabilita tutti i bottoni
    var optBtns = $els.quizOptions.querySelectorAll('.option-btn');
    optBtns.forEach(function (btn) {
      btn.classList.add('disabled');
      var idx = parseInt(btn.getAttribute('data-index'), 10);
      if (idx === q.correct) {
        btn.classList.add('correct');
      }
      if (idx === selected && !isCorrect) {
        btn.classList.add('wrong');
      }
    });

    // Mostra spiegazione
    if (q.explanation) {
      $els.quizExplanation.textContent = q.explanation;
      $els.quizExplanation.classList.remove('hidden');
    }

    // Registra risposta
    recordAnswer(q.id, isCorrect ? 'correct' : 'wrong');

    // Mostra prossima domanda
    if (currentSession.index < currentSession.questions.length - 1) {
      $els.btnQuizNext.classList.remove('hidden');
    } else {
      // Fine sessione — mostra bottone per tornare home
      $els.btnQuizNext.textContent = 'Torna alla home';
      $els.btnQuizNext.classList.remove('hidden');
    }
  }

  function handleQuizNext() {
    if (currentSession.index < currentSession.questions.length - 1) {
      currentSession.index++;
      $els.btnQuizNext.textContent = 'Prossima domanda';
      renderQuizQuestion();
    } else {
      window.location.hash = '#home';
    }
  }

  // === FLASHCARD RENDERING ===

  function renderFlashcardQuestion() {
    var q = currentSession.questions[currentSession.index];
    currentSession.answered = false;

    $els.flashcardCounter.textContent = 'Domanda ' + (currentSession.index + 1) + ' di ' + currentSession.questions.length;
    $els.flashcardAreaBadge.textContent = AREA_LABELS[q.area] || q.area;
    $els.flashcardQuestionText.textContent = q.text;

    // Nascondi risposta e valutazione
    $els.flashcardAnswer.classList.add('hidden');
    $els.selfAssess.classList.add('hidden');
    $els.btnFlashcardNext.classList.add('hidden');
    $els.btnShowAnswer.classList.remove('hidden');

    // Prepara il testo della risposta
    // Per flashcard: usa answer. Per quiz usate come flashcard: ricostruisci
    if (q.type === 'flashcard' && q.answer) {
      $els.flashcardAnswer.textContent = q.answer;
    } else if (q.type === 'quiz') {
      // Mostra la risposta corretta + spiegazione
      var answerText = q.options[q.correct];
      if (q.explanation) {
        answerText += '\n\n' + q.explanation;
      }
      $els.flashcardAnswer.textContent = answerText;
    }
  }

  function handleShowAnswer() {
    $els.flashcardAnswer.classList.remove('hidden');
    $els.btnShowAnswer.classList.add('hidden');
    $els.selfAssess.classList.remove('hidden');
  }

  function handleSelfAssess(result) {
    if (currentSession.answered) return;
    currentSession.answered = true;

    var q = currentSession.questions[currentSession.index];
    recordAnswer(q.id, result);

    $els.selfAssess.classList.add('hidden');

    if (currentSession.index < currentSession.questions.length - 1) {
      $els.btnFlashcardNext.classList.remove('hidden');
    } else {
      $els.btnFlashcardNext.textContent = 'Torna alla home';
      $els.btnFlashcardNext.classList.remove('hidden');
    }
  }

  function handleFlashcardNext() {
    if (currentSession.index < currentSession.questions.length - 1) {
      currentSession.index++;
      $els.btnFlashcardNext.textContent = 'Prossima domanda';
      renderFlashcardQuestion();
    } else {
      window.location.hash = '#home';
    }
  }

  // === STATS VIEW ===

  function updateStats() {
    // Accuracy complessiva
    var totalAnswered = 0;
    var totalCorrect = 0;
    var totalSeen = 0;

    allQuestions.forEach(function (q) {
      var p = getQuestionProgress(q.id);
      if (p.status !== 'unseen') totalSeen++;
      totalAnswered += p.total;
      totalCorrect += p.correct;
    });

    var accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
    $els.statsAccuracy.textContent = accuracy + '%';
    $els.statsSeen.textContent = totalSeen + '/' + allQuestions.length;

    // Per area
    var areas = getAreaStats();
    var areaKeys = Object.keys(areas).sort(function (a, b) {
      var la = AREA_LABELS[a] || a;
      var lb = AREA_LABELS[b] || b;
      return la.localeCompare(lb);
    });

    var html = '';
    areaKeys.forEach(function (areaKey) {
      var stats = areas[areaKey];
      var pctSeen = stats.total > 0 ? Math.round((stats.seen / stats.total) * 100) : 0;
      var pctAccuracy = stats.totalAnswered > 0 ? Math.round((stats.correctCount / stats.totalAnswered) * 100) : 0;
      var label = AREA_LABELS[areaKey] || areaKey;

      html += '<div class="stats-area-item">' +
        '<div class="stats-area-header">' +
        '<span class="stats-area-name">' + escapeHtml(label) + '</span>' +
        '<span class="stats-area-detail">' + pctAccuracy + '% corretto &middot; ' + stats.seen + '/' + stats.total + '</span>' +
        '</div>' +
        '<div class="progress-bar"><div class="progress-fill" style="width:' + pctSeen + '%"></div></div>' +
        '</div>';
    });
    $els.statsAreas.innerHTML = html;
  }

  // === RESET ===

  function handleReset() {
    if (confirm('Sei sicuro di voler resettare tutti i progressi? Questa azione non puo\' essere annullata.')) {
      progress = {};
      saveProgress();
      updateStats();
      alert('Progressi resettati.');
      window.location.hash = '#home';
    }
  }

  // === UTILITIES ===

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(text));
    return div.innerHTML;
  }

  // === EVENT BINDING ===

  function bindEvents() {
    // Home buttons
    $els.btnStartQuiz.addEventListener('click', function () {
      window.location.hash = '#quiz';
    });
    $els.btnStartFlashcard.addEventListener('click', function () {
      window.location.hash = '#flashcard';
    });

    // Quiz
    $els.btnQuizNext.addEventListener('click', handleQuizNext);
    $els.btnQuizBack.addEventListener('click', function () {
      window.location.hash = '#home';
    });

    // Flashcard
    $els.btnShowAnswer.addEventListener('click', handleShowAnswer);
    $els.btnFlashcardNext.addEventListener('click', handleFlashcardNext);
    $els.btnFlashcardBack.addEventListener('click', function () {
      window.location.hash = '#home';
    });

    // Self-assess buttons
    var assessBtns = $els.selfAssess.querySelectorAll('.btn');
    assessBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleSelfAssess(btn.getAttribute('data-assess'));
      });
    });

    // Stats
    $els.btnStatsBack.addEventListener('click', function () {
      window.location.hash = '#home';
    });
    $els.btnReset.addEventListener('click', handleReset);

    // Routing
    window.addEventListener('hashchange', handleHashChange);
  }

  // === DATA LOADING ===

  function loadData() {
    fetch('quiz-data.json')
      .then(function (response) {
        if (!response.ok) {
          throw new Error('HTTP ' + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        allQuestions = data.questions || [];
        if (allQuestions.length === 0) {
          showView('loading');
          document.querySelector('.loading-text').textContent = 'Nessuna domanda trovata nel file dati.';
          return;
        }
        loadProgress();
        showView('home');
        updateDashboard();
        // Gestisci hash iniziale
        if (window.location.hash && window.location.hash !== '#home') {
          navigate(window.location.hash);
        }
      })
      .catch(function (err) {
        console.error('Errore caricamento dati:', err);
        document.querySelector('.loading-text').textContent =
          'Errore nel caricamento dei dati. Verifica che quiz-data.json sia presente.';
      });
  }

  // === INIT ===

  function init() {
    initDomRefs();
    bindEvents();
    loadData();
  }

  // Avvia quando il DOM e' pronto
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
