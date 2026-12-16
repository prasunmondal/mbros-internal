// Ideas & Bugs (app/ideas/): the `dev` worksheet, the same backlog as the Android app's Ideas & Bugs screen
// (WorkTracker in the MBros_v3 repo) and the dev-backlog-triage skill. Entries are added and edited in place.
(() => {
    const STAGING_SHEET_ID = "1X6HriHjIE0XfAblDlE7Uf5a8JTHu00kW2SWvTFKL78w"; // the app's live database; app/statements/ too
    const SELECT_DEV = { type: "SELECT", spreadsheetId: STAGING_SHEET_ID, worksheet: "dev", id: "mbros-github-site-ideas" };
    const REPORTER_KEY = "mb-reporter";
    const NEW_ID = "new";

    // Values are stored as the enum names; labels and colours as in the app. `prefix` starts a new entry's id.
    const TYPES = [
        { value: "FEATURE", label: "Feature", prefix: "FEAT", color: "var(--info)" },
        { value: "BUG", label: "Bug", prefix: "BUG", color: "var(--danger)" },
        { value: "TASK", label: "Task", prefix: "TASK", color: "var(--wt-purple)" },
        { value: "IMPROVEMENT", label: "Improvement", prefix: "IMPR", color: "var(--brand)" }
    ];
    const TYPE_ALIASES = { IDEA: "FEATURE", IMPROVE: "IMPROVEMENT" }; // old names still in the sheet
    // Stored as the label ("Android"), the spelling the backlog skill reads.
    const PROJECTS = [
        { value: "ANDROID", label: "Android", color: "var(--brand)" },
        { value: "SITE", label: "Site", color: "var(--info)" },
        { value: "INTERNAL", label: "Internal", color: "var(--wt-purple)" }
    ];
    const LEVELS = [
        { value: "MINOR", label: "Minor", color: "var(--text-subtle)" },
        { value: "SUBSTANTIAL", label: "Substantial", color: "var(--accent)" },
        { value: "MAJOR", label: "Major", color: "var(--danger)" }
    ];
    const STATUSES = [
        { value: "OPEN", label: "Open", color: "var(--text)" },
        { value: "NEED_INFO", label: "Need info", color: "var(--accent)" },
        { value: "IN_PROGRESS", label: "In progress", color: "var(--info)" },
        { value: "TESTING", label: "Testing", color: "var(--wt-purple)" },
        { value: "DONE", label: "Done", color: "var(--brand)" },
        { value: "DISCARDED", label: "Discarded", color: "var(--text-subtle)" }
    ];
    const NO_TYPE_PREFIX = "ITEM";

    const byValue = (options, raw) => {
        const value = String(raw ?? "").trim().toUpperCase();
        return options.find(o => o.value === value) || null;
    };
    const typeOf = item => byValue(TYPES, TYPE_ALIASES[String(item.type ?? "").trim().toUpperCase()] || item.type);
    const projectOf = item => byValue(PROJECTS, item.projectName);
    const levelOf = item => byValue(LEVELS, item.changeLevel);
    // Set only by the Delete button; deleted entries are hidden unless the Deleted view is on.
    const DELETED = { value: "DELETED", label: "Deleted", color: "var(--danger)" };
    const statusOf = item => byValue([...STATUSES, DELETED], item.status) || STATUSES[0];
    const isDeleted = item => statusOf(item) === DELETED;
    const isClosed = item => ["DONE", "DISCARDED", DELETED.value].includes(statusOf(item).value);

    // ---------- Ids: "<PREFIX>-0001", one counter shared by all types ----------
    const ID_PATTERN = /^([A-Z]{1,4})-(\d{4,})$/;
    const idNumber = id => { const m = ID_PATTERN.exec(String(id).trim()); return m ? Number(m[2]) : null; };
    function nextId(existingIds, type) {
        const next = Math.max(0, ...existingIds.map(idNumber).filter(n => n !== null)) + 1;
        return `${type?.prefix || NO_TYPE_PREFIX}-${String(next).padStart(4, "0")}`;
    }
    // Newest first by the id's number (creation order); other ids by createdAt, after them.
    const newestFirst = items => [...items].sort((a, b) =>
        (idNumber(b.id) ?? -1) - (idNumber(a.id) ?? -1) || String(b.createdAt).localeCompare(String(a.createdAt)));

    // ---------- AI questions (aiQueries) and answers (aiAnswers), same format as the app ----------
    const QUESTION = /^\s*Q(\d+)\s*[:.)]\s*(.*)$/i;
    const ANSWER = /^\s*A(\d*)\s*:\s*(.*)$/; // capital A only, so "a) a choice" stays text
    const WHY = /^\s*Why\s*:\s*(.*)$/i;
    const OPTIONS = /^\s*Options?\s*:\s*(.*)$/i;
    const HEADER = /^\s*(#|-{2,}|={2,}).*$/;
    const join = (first, next, separator = " ") => [first.trim(), next.trim()].filter(Boolean).join(separator);
    const lines = text => String(text ?? "").split(/\r?\n/);

    function parseAnswers(aiAnswers) {
        const answers = new Map();
        let current = null;
        lines(aiAnswers).forEach(line => {
            const match = ANSWER.exec(line);
            if (match && match[1]) {
                current = Number(match[1]);
                answers.set(current, match[2].trim());
            } else if (current !== null) {
                answers.set(current, answers.get(current) + "\n" + line);
            }
        });
        answers.forEach((answer, number) => answers.set(number, answer.trim()));
        return answers;
    }

    function parseQuestions(item) {
        const questions = [];
        let field = "none"; // which part of the last question a plain line belongs to
        const last = () => questions[questions.length - 1];
        lines(item.aiQueries).forEach(line => {
            if (!line.trim()) return;
            let m;
            if ((m = QUESTION.exec(line))) {
                questions.push({ number: Number(m[1]), text: m[2].trim(), why: "", options: [], answer: "" });
                field = "text";
            } else if (HEADER.test(line)) {
                field = "none";
            } else if (!questions.length) {
                // text before the first question
            } else if ((m = WHY.exec(line))) {
                last().why = join(last().why, m[1]);
                field = "why";
            } else if ((m = OPTIONS.exec(line))) {
                last().options.push(...m[1].split("|").map(o => o.trim()).filter(Boolean));
                field = "none";
            } else if ((m = ANSWER.exec(line))) {
                last().answer = join(last().answer, m[2]);
                field = "answer";
            } else if (field === "text") {
                last().text = join(last().text, line);
            } else if (field === "answer") {
                last().answer = join(last().answer, line, "\n");
            } else {
                last().why = join(last().why, line);
            }
        });
        const answers = parseAnswers(item.aiAnswers);
        questions.forEach(q => { if (answers.get(q.number)) q.answer = answers.get(q.number); });
        return questions;
    }

    // The aiAnswers text after applying `edits` (number → answer; blank removes it); other answers are kept.
    function formatAnswers(existing, edits) {
        const merged = parseAnswers(existing);
        edits.forEach((answer, number) => {
            if (answer.trim()) merged.set(number, answer.trim()); else merged.delete(number);
        });
        return [...merged.entries()].sort((a, b) => a[0] - b[0]).map(([n, a]) => `A${n}: ${a}`).join("\n");
    }

    const unansweredCount = item => parseQuestions(item).filter(q => !q.answer.trim()).length;

    // ---------- Time: written as "2026-11-27T14:05:12+05:30"; a date cell comes back as a UTC "...Z" ----------
    const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
        day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata"
    });
    function nowIST() {
        return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19) + "+05:30";
    }
    function displayTime(raw) {
        const value = String(raw ?? "").trim();
        if (!value) return "";
        const local = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(value);
        const date = new Date(local ? value.replace(" ", "T") + "+05:30" : value);
        return isNaN(date) ? value : TIME_FORMAT.format(date);
    }

    // ---------- State ----------
    const state = {
        items: [],
        loading: false,
        saving: false,
        editingId: null,      // an item's id, NEW_ID while adding one, or null
        editorNode: null,     // the open editor, kept across re-renders so typing is not lost
        dirty: false,         // the open editor has changes
        filters: { type: null, project: null, status: null, needsAnswer: false, deleted: false, search: "" }
    };

    const $ = id => document.getElementById(id);
    const statusEl = $("status");

    function el(tag, props = {}, ...children) {
        const node = document.createElement(tag);
        Object.entries(props).forEach(([key, value]) => {
            if (value === undefined || value === null || value === false) return;
            if (key === "style") Object.entries(value).forEach(([name, v]) => node.style.setProperty(name, v));
            else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
            else if (key in node && key !== "list") node[key] = value;
            else node.setAttribute(key, value === true ? "" : value);
        });
        node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
        return node;
    }

    function pill(text, color, selected, onClick) {
        return el("button", {
            type: "button", className: "wt-pill" + (selected ? " is-selected" : ""),
            style: { "--c": color }, "aria-pressed": String(selected), onclick: onClick
        }, text);
    }
    const tag = (text, color) => el("span", { className: "wt-tag", style: { "--c": color } }, text);

    // ---------- Loading ----------
    async function load(fresh) {
        if (state.loading) return;
        state.loading = true;
        $("refreshBtn").disabled = true;
        Mb.setStatus(statusEl, "info", "Loading entries…");
        try {
            if (fresh) await DataCache.forget(SELECT_DEV);
            const [result] = await callSheetsApi([SELECT_DEV]);
            const seen = new Set();
            // A blank or repeated id (typed by hand) is skipped: the list needs unique ids.
            state.items = newestFirst(result.rows.filter(row => {
                const id = String(row.id ?? "").trim();
                if (!id || seen.has(id)) return false;
                seen.add(id);
                return true;
            }));
            Mb.setStatus(statusEl, null);
        } catch (error) {
            console.error("Could not load entries", error);
            Mb.setStatus(statusEl, "error", `Could not load entries: ${error.message}`);
        } finally {
            state.loading = false;
            $("refreshBtn").disabled = false;
            render();
        }
    }

    // ---------- Saving ----------
    // One request, never retried. A new entry gets the next id from a fresh read; an edit updates the row with its
    // id and sends only the fields this page edits, so AI columns written meanwhile are kept.
    async function save(original, edits) {
        const now = nowIST();
        const isNew = !original.id;
        let saved;
        if (isNew) {
            await DataCache.forget(SELECT_DEV);
            const [current] = await callSheetsApi([SELECT_DEV]);
            saved = { ...edits, id: nextId(current.rows.map(r => r.id), typeOf(edits)), createdAt: now, updatedAt: now };
            await callSheetsApi([{ type: "INSERT", spreadsheetId: STAGING_SHEET_ID, worksheet: "dev", rows: [saved], id: SELECT_DEV.id }]);
        } else {
            const values = { ...edits, updatedAt: now };
            const [result] = await callSheetsApi([{
                type: "UPDATE", spreadsheetId: STAGING_SHEET_ID, worksheet: "dev", id: SELECT_DEV.id,
                where: [{ column: "id", operator: "EQUALS", value: original.id }], values
            }]);
            if (!result.rowCount) throw new Error(`${original.id} is no longer in the sheet. Refresh the list and try again.`);
            saved = { ...original, ...values };
        }
        state.items = newestFirst([...state.items.filter(i => i.id !== saved.id), saved]);
        return saved;
    }

    // ---------- Rendering ----------
    function visibleItems() {
        const f = state.filters;
        const search = f.search.trim().toLowerCase();
        return state.items.filter(item =>
            isDeleted(item) === f.deleted &&
            (!f.type || typeOf(item)?.value === f.type) &&
            (!f.project || projectOf(item)?.value === f.project) &&
            (!f.status || statusOf(item).value === f.status) &&
            (!f.needsAnswer || unansweredCount(item) > 0) &&
            (!search || [item.id, item.title, item.description].some(v => String(v ?? "").toLowerCase().includes(search))));
    }

    function render() {
        renderCounts();
        renderFilters();
        renderList();
    }

    function renderCounts() {
        const kept = state.items.filter(item => !isDeleted(item));
        const open = kept.filter(item => !isClosed(item)).length;
        $("counts").textContent = kept.length ? `${open} open · ${kept.length} total` : "";
    }

    // "All" plus one pill per option; clicking the selected pill again clears it.
    function filterRow(container, options, key) {
        const selected = state.filters[key];
        const choose = value => () => { state.filters[key] = value; render(); };
        container.replaceChildren(
            pill("All", "var(--text)", !selected, choose(null)),
            ...options.map(o => pill(o.label, o.color, selected === o.value, choose(selected === o.value ? null : o.value))));
    }

    function renderFilters() {
        filterRow($("typeFilter"), TYPES, "type");
        filterRow($("projectFilter"), PROJECTS, "project");
        filterRow($("statusFilter"), STATUSES, "status");
        const needAnswers = state.items.filter(item => !isDeleted(item) && unansweredCount(item) > 0).length;
        const deleted = state.items.filter(isDeleted).length;
        const toggle = key => () => { state.filters[key] = !state.filters[key]; render(); };
        $("answerFilter").replaceChildren(
            needAnswers || state.filters.needsAnswer
                ? pill(`Needs your answer (${needAnswers})`, "var(--accent)", state.filters.needsAnswer, toggle("needsAnswer")) : "",
            deleted || state.filters.deleted
                ? pill(`Deleted (${deleted})`, DELETED.color, state.filters.deleted, toggle("deleted")) : "");
    }

    function renderList() {
        const list = $("list");
        const visible = visibleItems();
        const nodes = [];
        if (state.editingId && !state.editorNode) {
            state.editorNode = editor(state.editingId === NEW_ID ? { status: "OPEN" } : state.items.find(i => i.id === state.editingId));
        }
        if (state.editingId === NEW_ID) nodes.push(state.editorNode);
        if (!visible.length && !state.loading && state.editingId !== NEW_ID) {
            nodes.push(el("p", { className: "status status-empty" },
                state.items.length ? "No entries match the filters." : "Nothing logged yet. Press + New to add one."));
        }
        visible.forEach(item => nodes.push(state.editingId === item.id ? state.editorNode : card(item)));
        list.replaceChildren(...nodes);
    }

    function card(item) {
        const type = typeOf(item), status = statusOf(item), project = projectOf(item), level = levelOf(item);
        const questions = parseQuestions(item);
        const unanswered = questions.filter(q => !q.answer.trim()).length;
        const meta = [item.id, item.reporter ? `by ${item.reporter}` : "", displayTime(item.updatedAt || item.createdAt)]
            .filter(Boolean).join(" · ");
        return el("button", {
            type: "button",
            className: "wt-card" + (type?.value === "BUG" ? " is-bug" : "") + (isClosed(item) ? " is-closed" : "")
                + (status.value === "DISCARDED" || status === DELETED ? " is-discarded" : ""),
            style: { "--c": type?.color || "var(--border-strong)" },
            onclick: () => openEditor(item.id)
        },
            el("span", { className: "wt-card-title" }, item.title || "(no title)"),
            item.description ? el("span", { className: "wt-card-desc" }, item.description) : null,
            el("span", { className: "wt-card-foot" },
                type ? tag(type.label, type.color) : null,
                project ? tag(project.label, project.color) : null,
                level ? tag(level.label, level.color) : null,
                tag(status.label, status.color),
                unanswered ? tag(`${unanswered} to answer`, "var(--accent)") : questions.length ? tag("Answered", "var(--brand)") : null,
                el("span", { className: "wt-meta" }, meta)));
    }

    // In-place editor for a new entry ({} without id) or an existing one.
    function editor(item) {
        const isNew = !item.id;
        const choice = { type: typeOf(item), project: projectOf(item), level: levelOf(item), status: statusOf(item) };
        const questions = parseQuestions(item);
        const answers = new Map(questions.map(q => [q.number, q.answer]));
        const markDirty = () => { state.dirty = true; };

        const title = el("input", { className: "input", name: "title", value: item.title || "", placeholder: "Title", "aria-label": "Title", oninput: () => { markDirty(); updateSave(); } });
        const description = el("textarea", { className: "input wt-textarea", name: "description", rows: 3, placeholder: "Description", "aria-label": "Description", oninput: markDirty });
        description.value = item.description || "";
        const reporters = [...new Set(state.items.map(i => String(i.reporter ?? "").trim()).filter(Boolean))];
        const reporter = isNew ? el("input", {
            className: "input wt-reporter", name: "reporter", list: "wt-reporters", placeholder: "Your name", "aria-label": "Reporter",
            value: localStorage.getItem(REPORTER_KEY) || ""
        }) : null;

        const saveBtn = el("button", { type: "submit", className: "btn btn-primary" }, "Save");
        const cancelBtn = el("button", { type: "button", className: "btn btn-secondary", onclick: () => closeEditor() }, "Cancel");
        const updateSave = () => { saveBtn.disabled = state.saving || !title.value.trim(); };
        updateSave();
        // Only the status changes; other unsaved edits in the editor are dropped.
        const deleteBtn = isNew || isDeleted(item) ? null : el("button", {
            type: "button", className: "btn btn-secondary wt-delete",
            onclick: () => {
                if (confirm(`Mark ${item.id} as deleted? It is hidden here; the Deleted filter shows it again.`)) {
                    submit({ status: DELETED.value }, "Deleted");
                }
            }
        }, "Delete");

        async function submit(edits, doneVerb) {
            state.saving = true;
            form.querySelectorAll("input, textarea, button").forEach(c => { c.disabled = true; });
            Mb.setStatus(statusEl, "info", "Saving…");
            try {
                const saved = await save(item, edits);
                Mb.setStatus(statusEl, "success", `${doneVerb} ${saved.id}.`);
                state.saving = false;
                closeEditor(true);
            } catch (error) {
                console.error("Not saved", error);
                state.saving = false;
                Mb.setStatus(statusEl, "error", `Not saved: ${error.message} If the connection dropped, refresh before trying again: it may have been saved.`);
                form.querySelectorAll("input, textarea, button").forEach(c => { c.disabled = false; });
                updateSave();
            }
        }

        // Type, project and change start unselected; clicking the selected one clears it. Status always has one.
        function choiceRow(label, options, key, clearable) {
            const row = el("div", { className: "wt-pills" });
            const draw = () => row.replaceChildren(...options.map(o => pill(o.label, o.color, choice[key] === o, () => {
                choice[key] = clearable && choice[key] === o ? null : o;
                markDirty();
                draw();
                if (key === "type") form.style.setProperty("--c", choice.type?.color || "var(--border-strong)");
            })));
            draw();
            return el("div", { className: "wt-choice" }, el("span", { className: "label" }, label), row);
        }

        const form = el("form", {
            className: "wt-editor", style: { "--c": choice.type?.color || "var(--border-strong)" },
            onsubmit: async event => {
                event.preventDefault();
                if (state.saving || !title.value.trim()) return;
                // An unchanged choice keeps its sheet text (e.g. IDEA, TODO or "web internal" typed by hand).
                const keep = (current, initial, raw, value) => current === initial ? (raw ?? "") : (value ?? "");
                const edits = {
                    title: title.value.trim(),
                    description: description.value.trim(),
                    type: keep(choice.type, typeOf(item), item.type, choice.type?.value),
                    projectName: keep(choice.project, projectOf(item), item.projectName, choice.project?.label),
                    changeLevel: choice.level?.value || "",
                    status: keep(choice.status, statusOf(item), item.status, choice.status.value),
                    aiAnswers: formatAnswers(item.aiAnswers, answers)
                };
                if (isNew) {
                    edits.reporter = reporter.value.trim();
                    try { localStorage.setItem(REPORTER_KEY, edits.reporter); } catch { /* not remembered */ }
                }
                await submit(edits, "Saved");
            },
            onkeydown: event => {
                if (event.key === "Escape") { event.preventDefault(); closeEditor(); }
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
            }
        },
            el("div", { className: "wt-editor-head" },
                el("strong", {}, isNew ? "New entry · id is given when saved" : item.id),
                isNew ? null : el("span", { className: "subtle" },
                    [item.reporter ? `by ${item.reporter}` : "", displayTime(item.createdAt) ? `created ${displayTime(item.createdAt)}` : ""].filter(Boolean).join(" · "))),
            isDeleted(item) ? el("p", { className: "status status-error" }, "Deleted. Pick a status below and save to restore it.") : null,
            title,
            description,
            questions.length ? questionsSection(questions, answers, markDirty) : null,
            item.aiNotes ? el("details", { className: "wt-notes" }, el("summary", {}, "AI notes"), el("div", {}, item.aiNotes)) : null,
            choiceRow("Type", TYPES, "type", true),
            choiceRow("Project", PROJECTS, "project", true),
            choiceRow("Change", LEVELS, "level", true),
            choiceRow("Status", STATUSES, "status", false),
            el("div", { className: "wt-editor-actions" },
                reporter ? el("label", { className: "wt-reporter-field" }, el("span", { className: "label" }, "Reporter"), reporter,
                    el("datalist", { id: "wt-reporters" }, reporters.map(r => el("option", { value: r })))) : null,
                deleteBtn,
                el("span", { className: "subtle wt-hint" }, "Ctrl+Enter to save · Esc to cancel"),
                cancelBtn, saveBtn));
        return form;
    }

    // The AI's questions: choices as pills that fill the answer box (click again to clear), which stays editable.
    function questionsSection(questions, answers, markDirty) {
        const heading = el("strong", {});
        const updateHeading = () => {
            const left = questions.filter(q => !String(answers.get(q.number) ?? "").trim()).length;
            heading.textContent = left ? `Questions from AI · ${left} of ${questions.length} to answer` : "Questions from AI · all answered";
            heading.className = left ? "wt-warn" : "wt-good";
        };
        updateHeading();
        return el("div", { className: "wt-questions" }, heading, questions.map(q => {
            const box = el("textarea", {
                className: "input wt-textarea", rows: 1, "aria-label": `Answer to Q${q.number}`,
                placeholder: q.options.length ? "Pick above, or type your answer" : "Your answer",
                oninput: () => { answers.set(q.number, box.value); markDirty(); updateHeading(); drawOptions(); }
            });
            box.value = answers.get(q.number) || "";
            const options = el("div", { className: "wt-pills" });
            const drawOptions = () => options.replaceChildren(...q.options.map(option => {
                const chosen = box.value.trim().toLowerCase() === option.toLowerCase();
                return pill(option, "var(--info)", chosen, () => {
                    box.value = chosen ? "" : option;
                    answers.set(q.number, box.value);
                    markDirty(); updateHeading(); drawOptions();
                });
            }));
            drawOptions();
            return el("div", { className: "wt-question" },
                el("div", { className: "wt-q-text" }, el("span", { className: "wt-q-num" }, `Q${q.number}`), el("span", {}, q.text)),
                q.why ? el("div", { className: "subtle wt-q-indent" }, q.why) : null,
                q.options.length ? el("div", { className: "wt-q-indent" }, options) : null,
                el("div", { className: "wt-q-indent" }, box));
        }));
    }

    // ---------- Editor open / close ----------
    function canLeaveEditor() {
        return !state.saving && (!state.dirty || confirm("Discard your changes to this entry?"));
    }
    function openEditor(id) {
        if (state.editingId === id || !canLeaveEditor()) return;
        state.editingId = id;
        state.editorNode = null;
        state.dirty = false;
        renderList();
        state.editorNode.querySelector("[name=title]").focus({ preventScroll: true });
        state.editorNode.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    function closeEditor(saved) {
        if (!saved && !canLeaveEditor()) return;
        state.editingId = null;
        state.editorNode = null;
        state.dirty = false;
        render();
    }

    // ---------- Wiring ----------
    $("refreshBtn").addEventListener("click", () => {
        if (!canLeaveEditor()) return;
        Object.assign(state, { editingId: null, editorNode: null, dirty: false });
        load(true);
    });
    $("newBtn").addEventListener("click", () => openEditor(NEW_ID));
    $("search").addEventListener("input", event => { state.filters.search = event.target.value; renderList(); });
    document.addEventListener("keydown", event => {
        const typing = event.target.closest("input, textarea, select, [contenteditable]");
        if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "n") {
            event.preventDefault();
            openEditor(NEW_ID);
        }
    });
    window.addEventListener("beforeunload", event => { if (state.dirty) event.preventDefault(); });

    load(false);
})();
