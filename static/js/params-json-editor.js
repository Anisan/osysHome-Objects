/**
 * Хелпер синхронизации UI ↔ JSON-редактор params (Ace/Monaco).
 * Поле формы: #params (создаётся macros/code_editor).
 */
(function (global) {
    'use strict';

    var FIELD_ID = 'params';
    var EDITOR_KEY = 'params';
    var ACE_DOM_ID = 'editor-params';

    function getField() {
        return document.getElementById(FIELD_ID);
    }

    function pretty(raw) {
        var s = (raw == null ? '' : String(raw)).trim();
        if (!s) return '';
        try {
            return JSON.stringify(JSON.parse(s), null, 2);
        } catch (e) {
            return String(raw);
        }
    }

    function parseObject(raw) {
        var s = (raw == null ? '' : String(raw)).trim();
        if (!s) return {};
        var parsed = JSON.parse(s);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Params must be a JSON object');
        }
        return parsed;
    }

    function validate(raw) {
        var s = (raw == null ? '' : String(raw)).trim();
        if (!s) {
            return { ok: true, value: '' };
        }
        try {
            var obj = parseObject(s);
            return { ok: true, value: JSON.stringify(obj) };
        } catch (e) {
            return { ok: false, error: e.message || 'Invalid JSON' };
        }
    }

    function getAceEditor() {
        if (!global.ace || typeof global.ace.edit !== 'function') return null;
        var el = document.getElementById(ACE_DOM_ID);
        if (!el) return null;
        try {
            return global.ace.edit(ACE_DOM_ID);
        } catch (e) {
            return null;
        }
    }

    function getMonacoEditor() {
        if (!global.__monacoEditors) return null;
        return global.__monacoEditors[EDITOR_KEY] || null;
    }

    function getEditorValue() {
        var monacoEd = getMonacoEditor();
        if (monacoEd && typeof monacoEd.getValue === 'function') {
            return monacoEd.getValue();
        }
        var aceEd = getAceEditor();
        if (aceEd && typeof aceEd.getValue === 'function') {
            return aceEd.getValue();
        }
        var field = getField();
        return field ? field.value : '';
    }

    function setEditorValue(text) {
        var value = text == null ? '' : String(text);
        var field = getField();
        if (field) {
            field.value = value;
        }
        var monacoEd = getMonacoEditor();
        if (monacoEd && typeof monacoEd.setValue === 'function') {
            if (monacoEd.getValue() !== value) {
                monacoEd.setValue(value);
            }
            return;
        }
        var aceEd = getAceEditor();
        if (aceEd && typeof aceEd.setValue === 'function') {
            if (aceEd.getValue() !== value) {
                aceEd.setValue(value, -1);
            }
        }
    }

    function syncFieldFromEditor() {
        var field = getField();
        if (!field) return '';
        field.value = getEditorValue();
        return field.value;
    }

    function syncEditorFromField(doPretty) {
        var field = getField();
        if (!field) return;
        var text = doPretty ? pretty(field.value) : (field.value || '');
        setEditorValue(text);
    }

    function resizeEditor() {
        var monacoEd = getMonacoEditor();
        if (monacoEd && typeof monacoEd.layout === 'function') {
            try { monacoEd.layout(); } catch (e) { /* ignore */ }
        }
        var aceEd = getAceEditor();
        if (aceEd && typeof aceEd.resize === 'function') {
            try { aceEd.resize(); } catch (e) { /* ignore */ }
        }
    }

    /**
     * Базовый объект params из текущего поля (произвольные ключи сохраняются).
     */
    function readCurrentParams() {
        var field = getField();
        if (!field) return {};
        try {
            return parseObject(field.value || '');
        } catch (e) {
            return {};
        }
    }

    /**
     * Удаляет knownKeys из params, затем применяет patch (только определённые ключи).
     * patch[key] === undefined → ключ не трогаем после удаления (то есть удаляется).
     */
    function mergeKnownKeys(knownKeys, patch) {
        var params = readCurrentParams();
        (knownKeys || []).forEach(function (key) {
            delete params[key];
        });
        Object.keys(patch || {}).forEach(function (key) {
            var val = patch[key];
            if (val === undefined) return;
            params[key] = val;
        });
        return params;
    }

    function writeParamsObject(params) {
        var field = getField();
        if (!field) return;
        var text = '';
        if (params && typeof params === 'object' && !Array.isArray(params) && Object.keys(params).length > 0) {
            text = JSON.stringify(params);
        }
        // Пишем и в поле, и в Ace/Monaco: иначе обработчик submit редактора
        // затирает #params устаревшим содержимым (если вкладку JSON не открывали).
        setEditorValue(text);
    }

    /**
     * Синхронизация вкладок формы.
     * options:
     *  - form: HTMLFormElement
     *  - paramsTabBtnId: id кнопки вкладки Params
     *  - buildFromUi: function() — собрать params из UI в #params
     *  - loadToUi: function() — заполнить UI из #params
     *  - invalidMessage: строка ошибки JSON
     *  - handleSubmit: по умолчанию true; false — только синхронизация вкладок (submit снаружи)
     */
    function wireFormTabs(options) {
        var opts = options || {};
        var form = opts.form;
        var paramsTabBtnId = opts.paramsTabBtnId;
        var buildFromUi = opts.buildFromUi || function () {};
        var loadToUi = opts.loadToUi || function () {};
        var invalidMessage = opts.invalidMessage || 'Invalid JSON format';
        var handleSubmit = opts.handleSubmit !== false;
        var paramsTabActive = false;
        var paramsBtn = paramsTabBtnId ? document.getElementById(paramsTabBtnId) : null;

        function enterParamsTab() {
            buildFromUi();
            syncEditorFromField(true);
            // Monaco может ещё грузиться — повтор через кадр
            setTimeout(function () {
                syncEditorFromField(true);
                resizeEditor();
            }, 50);
            setTimeout(resizeEditor, 200);
            paramsTabActive = true;
        }

        function leaveParamsTab() {
            syncFieldFromEditor();
            var field = getField();
            var result = validate(field ? field.value : '');
            if (!result.ok) {
                global.alert(invalidMessage + (result.error ? ': ' + result.error : ''));
                if (paramsBtn && global.bootstrap && bootstrap.Tab) {
                    try {
                        bootstrap.Tab.getOrCreateInstance(paramsBtn).show();
                    } catch (e) { /* ignore */ }
                }
                return false;
            }
            if (field) field.value = result.value;
            loadToUi();
            paramsTabActive = false;
            return true;
        }

        if (paramsBtn) {
            paramsBtn.addEventListener('shown.bs.tab', function () {
                enterParamsTab();
            });
        }

        var tabButtons = form
            ? form.querySelectorAll('[data-bs-toggle="tab"]')
            : [];
        tabButtons.forEach(function (btn) {
            if (btn.id === paramsTabBtnId) return;
            btn.addEventListener('show.bs.tab', function (ev) {
                if (!paramsTabActive) return;
                if (!leaveParamsTab()) {
                    ev.preventDefault();
                    ev.stopPropagation();
                }
            });
        });

        function prepareForSubmit() {
            if (paramsTabActive) {
                syncFieldFromEditor();
            } else {
                buildFromUi();
                // Синхронизируем редактор до Ace/Monaco submit-sync
                syncEditorFromField(false);
            }
            var field = getField();
            var result = validate(field ? field.value : '');
            if (!result.ok) {
                global.alert(invalidMessage + (result.error ? ': ' + result.error : ''));
                if (paramsBtn && global.bootstrap && bootstrap.Tab) {
                    try {
                        bootstrap.Tab.getOrCreateInstance(paramsBtn).show();
                    } catch (err) { /* ignore */ }
                }
                return false;
            }
            // Нормализованное значение снова в поле и редактор
            setEditorValue(result.value);
            return true;
        }

        if (form && handleSubmit) {
            // capture: true — успеть обновить редактор до submit-listener Ace/Monaco
            form.addEventListener('submit', function (e) {
                if (!prepareForSubmit()) {
                    e.preventDefault();
                    e.stopPropagation();
                    return false;
                }
                return true;
            }, true);
        }

        return {
            isParamsTabActive: function () { return paramsTabActive; },
            enterParamsTab: enterParamsTab,
            leaveParamsTab: leaveParamsTab,
            prepareForSubmit: prepareForSubmit
        };
    }

    global.ParamsJsonEditor = {
        FIELD_ID: FIELD_ID,
        getField: getField,
        pretty: pretty,
        parseObject: parseObject,
        validate: validate,
        getEditorValue: getEditorValue,
        setEditorValue: setEditorValue,
        syncFieldFromEditor: syncFieldFromEditor,
        syncEditorFromField: syncEditorFromField,
        resizeEditor: resizeEditor,
        readCurrentParams: readCurrentParams,
        mergeKnownKeys: mergeKnownKeys,
        writeParamsObject: writeParamsObject,
        wireFormTabs: wireFormTabs
    };
})(window);
