(() => {
    'use strict';
    const script = document.currentScript;
    const assetRoot = new URL('../', script.src);
    const api = location.origin === 'https://mpudeyan.github.io'
        ? new URL('https://mpudeyan.top/finance/api/public/ai-assistant/ask')
        : new URL('../api/public/ai-assistant/ask', assetRoot);
    const launch = document.getElementById('ai-launch');
    const dialog = document.getElementById('ai-dialog');
    if (!launch || !dialog) return;

    const first = document.getElementById('ai-first-question');
    const form = document.getElementById('ai-composer');
    const input = document.getElementById('ai-question');
    const chat = document.getElementById('ai-chat');
    const welcome = document.getElementById('ai-welcome');
    const send = document.getElementById('ai-send');
    const newChat = document.getElementById('ai-new');

    const collapse = document.getElementById('ai-collapse');
    const count = document.getElementById('ai-count');
    const labels = {
        ru: {
            title: 'ИИ-помощник', subtitle: 'Профессиональное портфолио',
            placeholder: 'ИИ-помощник: спроси про кандидата любую информацию',
            followup: 'Задай вопрос о кандидате…', send: 'Отправить',
            new: 'Новый диалог', close: 'Закрыть',
            collapse: 'Свернуть чат', expand: 'Развернуть чат',
            welcome: 'Чем могу помочь?', welcomeText: 'Спроси об опыте, технологиях или проектах Мкртича Пудеяна.',
            q1: 'Какой опыт работы с Greenplum?', q2: 'Какие проекты с Kafka?',
            q3: 'Какие ключевые достижения кандидата?',
            user: 'Вы', assistant: 'ИИ-помощник', loading: 'Готовлю ответ…',
            service: 'ИИ-помощник пока недоступен. Попробуй позже.',
            limit: 'Достигнут лимит запросов или бюджет помощника. Попробуй позже.',
            session: 'Сессия больше недоступна. Начни новый диалог.',
            busy: 'Предыдущий запрос ещё обрабатывается. Подожди немного.',
            context: 'Контекст слишком большой. Начни новый диалог.',
            invalid: 'Проверь вопрос: от 1 до 500 символов.',
            failure: 'Не удалось получить ответ. Можно повторить вопрос.',
            timeout: 'Ответ не получен вовремя. Попробуй позже.',
            file: 'Для работы помощника открой портфолио через локальный сервер.',
        },
        en: {
            title: 'AI Assistant', subtitle: 'Professional portfolio',
            placeholder: 'AI Assistant: ask anything about the candidate',
            followup: 'Ask about the candidate…', send: 'Send',
            new: 'New conversation', close: 'Close',
            collapse: 'Collapse chat', expand: 'Expand chat',
            welcome: 'How can I help?', welcomeText: 'Ask about Mkrtich Pudeyan’s experience, technologies or projects.',
            q1: 'What experience does he have with Greenplum?', q2: 'What projects used Kafka?',
            q3: 'What are the candidate’s key achievements?',
            user: 'You', assistant: 'AI Assistant', loading: 'Preparing an answer…',
            service: 'The assistant is currently unavailable. Try again later.',
            limit: 'The request or budget limit has been reached. Try again later.',
            session: 'This session is no longer available. Start a new conversation.',
            busy: 'The previous request is still in progress. Please wait.',
            context: 'The conversation is too long. Start a new conversation.',
            invalid: 'Check the question: 1 to 500 characters.',
            failure: 'Could not get an answer. You may try asking again.',
            timeout: 'The response timed out. Try again later.',
            file: 'Open the portfolio through your local server to use the assistant.',
        },
    };
    const t = key => labels[document.documentElement.lang === 'en' ? 'en' : 'ru'][key];
    let token = null;
    let pending = false;
    let sessionInvalid = false;
    let restoreFocus = null;

    function syncLanguage() {
        document.querySelectorAll('[data-ai-text]').forEach(node => {
            node.textContent = t(node.dataset.aiText);
        });
        document.querySelectorAll('[data-ai-label]').forEach(node => {
            node.setAttribute('aria-label', t(node.dataset.aiLabel));
        });
        document.querySelectorAll('[data-ai-title]').forEach(node => {
            node.title = t(node.dataset.aiTitle);
        });
        first.placeholder = t('placeholder');
        input.placeholder = t('followup');
    }

    function syncControls() {
        send.disabled = pending || sessionInvalid || !input.value.trim();
        newChat.disabled = pending;
        first.disabled = pending;
        // The panel remains reopenable while a request is running.
        launch.querySelector('button').disabled = false;
        input.disabled = pending || sessionInvalid;
        count.textContent = input.value.length + '/500';
    }

    function syncCollapse() {
        const collapsed = document.body.classList.contains('ai-panel-collapsed');
        collapse.setAttribute('aria-expanded', String(!collapsed));
        collapse.setAttribute('aria-label', t(collapsed ? 'expand' : 'collapse'));
        collapse.title = t(collapsed ? 'expand' : 'collapse');
    }

    function openDialog() {
        if (!dialog.open) {
            restoreFocus = document.activeElement;
            dialog.show(); // Non-modal: the portfolio remains interactive.
            document.body.classList.add('ai-panel-visible');
        }
        document.body.classList.remove('ai-panel-collapsed');
        syncCollapse();
        if (!pending && !sessionInvalid) input.focus();
    }

    function scrollChat() { chat.scrollTop = chat.scrollHeight; }

    // Only text nodes and <strong> are produced, never raw model HTML.
    function renderSafeText(node, value) {
        const parts = value.split(/(\*\*[^*\n]+\*\*)/g);
        for (const part of parts) {
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                const strong = document.createElement('strong');
                strong.textContent = part.slice(2, -2);
                node.append(strong);
            } else {
                node.append(document.createTextNode(part));
            }
        }
    }

    function appendMessage(kind, text, key = null) {
        welcome.hidden = true;
        const row = document.createElement('div');
        row.className = 'ai-message ai-' + kind;
        const label = document.createElement('span');
        label.className = 'ai-message-label';
        label.dataset.aiText = kind === 'user' ? 'user' : 'assistant';
        label.textContent = t(label.dataset.aiText);
        const bubble = document.createElement('div');
        bubble.className = 'ai-bubble';
        if (key) {
            bubble.dataset.aiText = key;
            bubble.textContent = t(key);
        } else if (kind === 'assistant') {
            renderSafeText(bubble, text);
        } else {
            bubble.textContent = text;
        }
        row.append(label, bubble);
        chat.append(row);
        scrollChat();
        return row;
    }

    function errorKey(status) {
        if (status === 401) return 'session';
        if (status === 409) return 'busy';
        if (status === 413) return 'context';
        if (status === 422) return 'invalid';
        if (status === 429) return 'limit';
        if (status === 503) return 'service';
        return 'failure';
    }

    async function ask(question) {
        question = question.trim();
        if (pending) return;
        openDialog();
        if (sessionInvalid) return;
        if (!question || question.length > 500) {
            appendMessage('error', '', 'invalid');
            return;
        }
        if (location.protocol === 'file:') {
            appendMessage('error', '', 'file');
            return;
        }
        pending = true;
        first.value = '';
        input.value = '';
        appendMessage('user', question);
        const waiting = appendMessage('loading', '', 'loading');
        chat.setAttribute('aria-busy', 'true');
        syncControls();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45000);

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers.Authorization = 'Bearer ' + token;
            const response = await fetch(api, {
                method: 'POST', headers,
                body: JSON.stringify({ question }),
                credentials: 'omit',
                cache: 'no-store',
                signal: controller.signal,
            });
            waiting.remove();
            if (!response.ok) {
                if (response.status === 401 || response.status === 413) sessionInvalid = true;
                appendMessage('error', '', errorKey(response.status));
                return;
            }
            const result = await response.json();
            if (typeof result.answer !== 'string' || !result.answer.trim() ||
                typeof result.session_token !== 'string' ||
                !/^[A-Za-z0-9_-]{43}$/.test(result.session_token)) {
                throw new Error('Invalid API response');
            }
            token = result.session_token;
            appendMessage('assistant', result.answer);
        } catch (error) {
            waiting.remove();
            appendMessage('error', '', error.name === 'AbortError' ? 'timeout' : 'failure');
        } finally {
            clearTimeout(timer);
            pending = false;
            chat.setAttribute('aria-busy', 'false');
            syncControls();
            if (dialog.open && !sessionInvalid && !document.body.classList.contains('ai-panel-collapsed')) input.focus();
        }
    }

    launch.addEventListener('submit', event => {
        event.preventDefault();
        if (window.matchMedia('(max-width: 1200px)').matches) {
            openDialog();
            return;
        }
        const question = first.value.trim();
        if (pending) { openDialog(); return; }
        if (question) {
            if (sessionInvalid) { openDialog(); return; }
            ask(question);
        } else openDialog();
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        if (input.value.trim()) ask(input.value);
    });
    input.addEventListener('input', syncControls);
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (!send.disabled) form.requestSubmit();
        }
    });
    document.querySelectorAll('[data-ai-question]').forEach(button => {
        button.addEventListener('click', () => ask(t(button.dataset.aiQuestion)));
    });

    collapse.addEventListener('click', () => {
        document.body.classList.toggle('ai-panel-collapsed');
        syncCollapse();
        if (!document.body.classList.contains('ai-panel-collapsed') && !pending && !sessionInvalid) input.focus();
    });
    dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            document.body.classList.add('ai-panel-collapsed');
            syncCollapse();
            launch.querySelector('button').focus();
        }
    });
    dialog.addEventListener('close', () => {
        document.body.classList.remove('ai-panel-visible', 'ai-panel-collapsed');
        syncCollapse();
        if (restoreFocus && !restoreFocus.disabled) restoreFocus.focus();
        else launch.querySelector('button').focus();
    });
    newChat.addEventListener('click', () => {
        if (pending) return;
        token = null;
        sessionInvalid = false;
        chat.querySelectorAll('.ai-message').forEach(node => node.remove());
        welcome.hidden = false;
        input.value = '';
        syncControls();
        input.focus();
    });
    new MutationObserver(() => { syncLanguage(); syncCollapse(); }).observe(document.documentElement, {
        attributes: true, attributeFilter: ['lang'],
    });
    syncLanguage();
    syncCollapse();
    syncControls();

    // Do not display an unstyled form if the stylesheet failed to load.
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = new URL('css/ai-assistant.css', assetRoot);
    stylesheet.addEventListener('load', () => {
        launch.hidden = false;

        document.body.classList.add(
            'ai-panel-visible',
            'ai-panel-collapsed'
        );

        dialog.show();
        syncCollapse();

        if (document.activeElement === collapse) {
            collapse.blur();
        }
    }, { once: true });
    document.head.append(stylesheet);
})();
