// Forms screen: list + a guided wizard for creating/editing a form. There
// is no standalone Questions tab — adding a question to a form is a
// minimal two-choice step ("use an existing question" vs. "create a new
// one"), and creating a new question is its own one-field-at-a-time
// sub-flow rather than one big form. This is the "questions should be
// reusable... pick previously created or create new" requirement from
// PROJECT_SPEC.md, kept deliberately uncluttered per the redesign — see
// the decision log there for what changed and why.

window.Screens = window.Screens || {};

window.Screens.forms = {
  async render(container) {
    container.innerHTML = `
      <h2>Forms</h2>
      <div id="forms-list-area"></div>
      <div id="wizard-root"></div>
    `;

    const listArea = container.querySelector('#forms-list-area');
    const wizardRoot = container.querySelector('#wizard-root');

    // Cached and refreshed whenever the wizard creates a new question, so
    // the "pick an existing question" list stays current without a full
    // screen reload.
    let allQuestions = await window.rtr.questions.list();

    async function renderList() {
      const formsList = await window.rtr.forms.list();

      if (formsList.length === 0) {
        listArea.innerHTML = `
          <div class="empty-state">
            <p>No forms yet.</p>
            <button type="button" id="create-form-btn">+ Create Form</button>
          </div>
        `;
      } else {
        listArea.innerHTML = `
          <div class="form-actions"><button type="button" id="create-form-btn">+ Create Form</button></div>
          <table class="data-table">
            <thead>
              <tr><th>Name</th><th>Active</th><th>Created</th><th>Last modified</th><th></th></tr>
            </thead>
            <tbody id="forms-tbody"></tbody>
          </table>
        `;
        const tbody = listArea.querySelector('#forms-tbody');
        formsList.forEach((f) => {
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${escapeHtml(f.Fname)}</td>
            <td>${f.IsActive ? 'Yes' : 'No'}</td>
            <td>${f.DateTimeCreated}</td>
            <td>${f.LastModified}</td>
            <td></td>
          `;
          const actionsTd = tr.querySelector('td:last-child');

          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', () => openWizard({ mode: 'edit', form: f }));

          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.textContent = f.IsActive ? 'Deactivate' : 'Activate';
          toggleBtn.addEventListener('click', async () => {
            await window.rtr.forms.setActive(f.FormID, !f.IsActive);
            await renderList();
          });

          const deleteBtn = document.createElement('button');
          deleteBtn.type = 'button';
          deleteBtn.textContent = 'Delete';
          deleteBtn.addEventListener('click', () => deleteForm(f.FormID));

          actionsTd.append(editBtn, toggleBtn, deleteBtn);
          tbody.appendChild(tr);
        });
      }

      listArea
        .querySelector('#create-form-btn')
        .addEventListener('click', () => openWizard({ mode: 'create' }));
    }

    async function deleteForm(formId) {
      if (!confirm('Delete this form? This fails if it already has submissions — deactivate it instead.')) {
        return;
      }
      try {
        await window.rtr.forms.delete(formId);
        await renderList();
      } catch (err) {
        alert(`Could not delete: ${friendlyErrorMessage(err)}`);
      }
    }

    // --- The wizard ---------------------------------------------------
    // mode 'create' starts on the dedicated "name" step (a focused first
    // prompt for a brand new form). mode 'edit' skips straight to the
    // "questions" step, which also has its own name field so renaming is
    // still possible there.
    async function openWizard({ mode, form }) {
      const state = {
        mode,
        formId: form ? form.FormID : null,
        fname: form ? form.Fname : '',
        selectedIds: form ? (await window.rtr.forms.getQuestions(form.FormID)).map((q) => q.QuestionID) : [],
      };

      function closeWizard() {
        wizardRoot.innerHTML = '';
      }

      function renderNameStep() {
        wizardRoot.innerHTML = `
          <div class="modal-backdrop">
            <div class="modal-box">
              <h3>New Form</h3>
              <p class="hint">What's the name of this form?</p>
              <label>Form name <input id="wiz-fname" value="${escapeHtml(state.fname)}" required /></label>
              <div class="form-actions">
                <button type="button" id="wiz-next-btn">Next →</button>
                <button type="button" id="wiz-cancel-btn">Cancel</button>
              </div>
            </div>
          </div>
        `;
        wizardRoot.querySelector('#wiz-cancel-btn').addEventListener('click', closeWizard);
        wizardRoot.querySelector('#wiz-next-btn').addEventListener('click', () => {
          const name = wizardRoot.querySelector('#wiz-fname').value.trim();
          if (!name) {
            alert('Enter a form name to continue.');
            return;
          }
          state.fname = name;
          renderQuestionsStep();
        });
      }

      function renderQuestionsStep() {
        wizardRoot.innerHTML = `
          <div class="modal-backdrop">
            <div class="modal-box modal-box-wide">
              <h3>${state.mode === 'create' ? 'New Form' : 'Edit Form'}</h3>
              <label>Form name <input id="wiz-fname-2" value="${escapeHtml(state.fname)}" required /></label>

              <div id="wiz-selected-list"></div>

              <h4 id="wiz-add-heading"></h4>
              <div id="wiz-add-panel"></div>

              <div class="form-actions">
                ${state.mode === 'create' ? '<button type="button" id="wiz-back-btn">← Back</button>' : ''}
                <button type="button" id="wiz-finish-btn">Save form</button>
                <button type="button" id="wiz-cancel-btn">Cancel</button>
              </div>
            </div>
          </div>
        `;

        renderSelectedList();
        renderAddChooser();

        wizardRoot.querySelector('#wiz-cancel-btn').addEventListener('click', closeWizard);
        wizardRoot.querySelector('#wiz-finish-btn').addEventListener('click', finishWizard);
        const backBtn = wizardRoot.querySelector('#wiz-back-btn');
        if (backBtn) backBtn.addEventListener('click', renderNameStep);
      }

      function renderSelectedList() {
        const el = wizardRoot.querySelector('#wiz-selected-list');
        wizardRoot.querySelector('#wiz-add-heading').textContent = `Question ${state.selectedIds.length + 1}`;

        if (state.selectedIds.length === 0) {
          el.innerHTML = `<p class="hint">No questions added yet.</p>`;
          return;
        }
        el.innerHTML = '';
        state.selectedIds.forEach((id, index) => {
          const q = allQuestions.find((question) => question.QuestionID === id);
          if (!q) return; // defensive: shouldn't happen, question always created before being added

          const row = document.createElement('div');
          row.className = 'picker-row';
          const label = document.createElement('span');
          label.textContent = `${index + 1}. ${q.Qname} (${q.AnswerType})`;

          const upBtn = document.createElement('button');
          upBtn.type = 'button';
          upBtn.textContent = '↑';
          upBtn.disabled = index === 0;
          upBtn.addEventListener('click', () => {
            [state.selectedIds[index - 1], state.selectedIds[index]] =
              [state.selectedIds[index], state.selectedIds[index - 1]];
            renderSelectedList();
          });

          const downBtn = document.createElement('button');
          downBtn.type = 'button';
          downBtn.textContent = '↓';
          downBtn.disabled = index === state.selectedIds.length - 1;
          downBtn.addEventListener('click', () => {
            [state.selectedIds[index + 1], state.selectedIds[index]] =
              [state.selectedIds[index], state.selectedIds[index + 1]];
            renderSelectedList();
          });

          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.textContent = 'Remove';
          removeBtn.addEventListener('click', () => {
            state.selectedIds.splice(index, 1);
            renderSelectedList();
          });

          row.append(label, upBtn, downBtn, removeBtn);
          el.appendChild(row);
        });
      }

      // The minimal "what next" step: exactly two big choices, nothing
      // else on screen. Replaces the old tabbed existing/new panel.
      function renderAddChooser() {
        const panel = wizardRoot.querySelector('#wiz-add-panel');
        panel.innerHTML = `
          <div class="wiz-choice-row">
            <button type="button" id="wiz-choose-existing-btn" class="wiz-big-choice">Use an existing question</button>
            <button type="button" id="wiz-choose-new-btn" class="wiz-big-choice">Create a new question</button>
          </div>
        `;
        panel.querySelector('#wiz-choose-existing-btn').addEventListener('click', renderExistingPicker);
        panel.querySelector('#wiz-choose-new-btn').addEventListener('click', startNewQuestionFlow);
      }

      // Scrollable + searchable list of not-yet-selected questions. Just
      // search and Add — no inline edit/delete here anymore, deliberately,
      // to keep this screen to exactly what it's for. (Editing/deleting an
      // existing question can come back later if it turns out to be
      // missed — see PROJECT_SPEC.md.)
      function renderExistingPicker() {
        const panel = wizardRoot.querySelector('#wiz-add-panel');
        const available = allQuestions.filter((q) => !state.selectedIds.includes(q.QuestionID));

        panel.innerHTML = `
          <input type="text" id="wiz-search" placeholder="Search questions…" />
          <div id="wiz-existing-scroll" class="wiz-scroll-list"></div>
          <div class="form-actions"><button type="button" id="wiz-existing-back-btn">← Back</button></div>
        `;

        function renderRows(filterText) {
          const listEl = panel.querySelector('#wiz-existing-scroll');
          const needle = filterText.trim().toLowerCase();
          const filtered = needle
            ? available.filter(
                (q) => q.Qname.toLowerCase().includes(needle) || q.Qtext.toLowerCase().includes(needle)
              )
            : available;

          if (filtered.length === 0) {
            listEl.innerHTML = `<p class="hint">${available.length === 0 ? 'No other existing questions — create a new one instead.' : 'No matches.'}</p>`;
            return;
          }

          listEl.innerHTML = '';
          filtered.forEach((q) => {
            const row = document.createElement('div');
            row.className = 'picker-row';
            const label = document.createElement('span');
            label.textContent = `${q.Qname} (${q.AnswerType})`;
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.textContent = 'Add';
            addBtn.addEventListener('click', () => {
              state.selectedIds.push(q.QuestionID);
              renderSelectedList();
              renderAddChooser(); // back to the two-choice step for the next question
            });
            row.append(label, addBtn);
            listEl.appendChild(row);
          });
        }

        renderRows('');
        panel.querySelector('#wiz-search').addEventListener('input', (e) => renderRows(e.target.value));
        panel.querySelector('#wiz-existing-back-btn').addEventListener('click', renderAddChooser);
      }

      // One field per screen, in a fixed order with two steps conditional
      // on earlier answers (photo path only if they said the question needs
      // a photo; choices only if the answer type is multiple_choice). The
      // step list is recomputed from the current draft on every render, so
      // "Step X of Y" and Back both stay correct even after changing an
      // earlier answer that adds/removes a conditional step.
      function startNewQuestionFlow() {
        const draft = {
          qname: '',
          qtext: '',
          hasPhoto: null,
          qphoto: '',
          answerType: null,
          options: [],
          canBeSkipped: null,
        };
        let stepIndex = 0;

        function computeSteps() {
          const steps = ['name', 'text', 'photoChoice'];
          if (draft.hasPhoto) steps.push('photoPath');
          steps.push('answerType');
          if (draft.answerType === 'multiple_choice') steps.push('choices');
          steps.push('skippable', 'review');
          return steps;
        }

        function goNext() {
          stepIndex++;
          renderStep();
        }
        function goBack() {
          stepIndex--;
          renderStep();
        }

        function renderStep() {
          const steps = computeSteps();
          if (stepIndex >= steps.length) stepIndex = steps.length - 1;
          const stepName = steps[stepIndex];
          const panel = wizardRoot.querySelector('#wiz-add-panel');
          const progress = `<p class="hint wiz-progress">Step ${stepIndex + 1} of ${steps.length}</p>`;
          const heading = draft.qname ? `<h4>${escapeHtml(draft.qname)}</h4>` : '<h4>New Question</h4>';
          const backBtn = '<button type="button" id="wiz-q-back-btn">← Back</button>';

          if (stepName === 'name') {
            panel.innerHTML = `
              ${progress}
              <h4>New Question</h4>
              <label>Question name <input id="wiz-q-name" value="${escapeHtml(draft.qname)}" /></label>
              <div class="form-actions">
                <button type="button" id="wiz-q-next-btn">Next →</button>
                <button type="button" id="wiz-q-cancel-btn">Cancel</button>
              </div>
            `;
            panel.querySelector('#wiz-q-next-btn').addEventListener('click', () => {
              const val = panel.querySelector('#wiz-q-name').value.trim();
              if (!val) return alert('Enter a name for this question.');
              draft.qname = val;
              goNext();
            });
            panel.querySelector('#wiz-q-cancel-btn').addEventListener('click', renderAddChooser);
            return;
          }

          if (stepName === 'text') {
            panel.innerHTML = `
              ${progress}${heading}
              <label>Question text <textarea id="wiz-q-text">${escapeHtml(draft.qtext)}</textarea></label>
              <div class="form-actions">${backBtn}<button type="button" id="wiz-q-next-btn">Next →</button></div>
            `;
            panel.querySelector('#wiz-q-next-btn').addEventListener('click', () => {
              const val = panel.querySelector('#wiz-q-text').value.trim();
              if (!val) return alert('Enter the question text.');
              draft.qtext = val;
              goNext();
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'photoChoice') {
            panel.innerHTML = `
              ${progress}${heading}
              <p>Does this question need an illustrative photo attached?</p>
              <p class="hint">(A reference photo shown with the question itself — not a submitter's answer.)</p>
              <div class="wiz-choice-row">
                <button type="button" id="wiz-photo-yes-btn" class="wiz-big-choice">Yes</button>
                <button type="button" id="wiz-photo-no-btn" class="wiz-big-choice">No</button>
              </div>
              <div class="form-actions">${backBtn}</div>
            `;
            panel.querySelector('#wiz-photo-yes-btn').addEventListener('click', () => {
              draft.hasPhoto = true;
              goNext();
            });
            panel.querySelector('#wiz-photo-no-btn').addEventListener('click', () => {
              draft.hasPhoto = false;
              draft.qphoto = '';
              goNext();
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'photoPath') {
            panel.innerHTML = `
              ${progress}${heading}
              <label>Photo path
                <input id="wiz-q-photo" value="${escapeHtml(draft.qphoto)}" placeholder="Not a real upload yet — file picker comes later" />
              </label>
              <div class="form-actions">${backBtn}<button type="button" id="wiz-q-next-btn">Next →</button></div>
            `;
            panel.querySelector('#wiz-q-next-btn').addEventListener('click', () => {
              draft.qphoto = panel.querySelector('#wiz-q-photo').value.trim();
              goNext();
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'answerType') {
            panel.innerHTML = `
              ${progress}${heading}
              <p>What's the answer type?</p>
              <div class="wiz-choice-row">
                <button type="button" data-type="text" class="wiz-big-choice">Text input</button>
                <button type="button" data-type="multiple_choice" class="wiz-big-choice">Multiple choice</button>
                <button type="button" data-type="photo" class="wiz-big-choice">Photo (submitter uploads)</button>
              </div>
              <div class="form-actions">${backBtn}</div>
            `;
            panel.querySelectorAll('button[data-type]').forEach((btn) => {
              btn.addEventListener('click', () => {
                draft.answerType = btn.dataset.type;
                if (draft.answerType !== 'multiple_choice') draft.options = [];
                goNext();
              });
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'choices') {
            panel.innerHTML = `
              ${progress}${heading}
              <p>Add the choices for this question.</p>
              <div id="wiz-q-choices-list"></div>
              <button type="button" id="wiz-q-add-choice-btn">+ Add choice</button>
              <div class="form-actions">${backBtn}<button type="button" id="wiz-q-next-btn">Next →</button></div>
            `;
            function renderChoices() {
              const listEl = panel.querySelector('#wiz-q-choices-list');
              listEl.innerHTML = '';
              draft.options.forEach((text, i) => {
                const row = document.createElement('div');
                row.className = 'option-row';
                const input = document.createElement('input');
                input.value = text;
                input.placeholder = `Choice ${i + 1}`;
                input.addEventListener('input', (e) => {
                  draft.options[i] = e.target.value;
                });
                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.textContent = 'Remove';
                removeBtn.addEventListener('click', () => {
                  draft.options.splice(i, 1);
                  renderChoices();
                });
                row.append(input, removeBtn);
                listEl.appendChild(row);
              });
            }
            renderChoices();
            panel.querySelector('#wiz-q-add-choice-btn').addEventListener('click', () => {
              draft.options.push('');
              renderChoices();
            });
            panel.querySelector('#wiz-q-next-btn').addEventListener('click', () => {
              const clean = draft.options.map((t) => t.trim()).filter(Boolean);
              if (clean.length < 2) return alert('Add at least 2 choices.');
              draft.options = clean;
              goNext();
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'skippable') {
            panel.innerHTML = `
              ${progress}${heading}
              <p>Should this question be skippable?</p>
              <div class="wiz-choice-row">
                <button type="button" id="wiz-skip-yes-btn" class="wiz-big-choice">Yes</button>
                <button type="button" id="wiz-skip-no-btn" class="wiz-big-choice">No</button>
              </div>
              <div class="form-actions">${backBtn}</div>
            `;
            panel.querySelector('#wiz-skip-yes-btn').addEventListener('click', () => {
              draft.canBeSkipped = true;
              goNext();
            });
            panel.querySelector('#wiz-skip-no-btn').addEventListener('click', () => {
              draft.canBeSkipped = false;
              goNext();
            });
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            return;
          }

          if (stepName === 'review') {
            panel.innerHTML = `
              ${progress}
              <h4>Review</h4>
              <p><strong>${escapeHtml(draft.qname)}</strong></p>
              <p>${escapeHtml(draft.qtext)}</p>
              <p class="hint">Type: ${draft.answerType}${draft.answerType === 'multiple_choice' ? ` (${draft.options.map(escapeHtml).join(', ')})` : ''}</p>
              <p class="hint">Skippable: ${draft.canBeSkipped ? 'Yes' : 'No'}</p>
              <div class="form-actions">${backBtn}<button type="button" id="wiz-q-confirm-btn">Add to form</button></div>
            `;
            panel.querySelector('#wiz-q-back-btn').addEventListener('click', goBack);
            panel.querySelector('#wiz-q-confirm-btn').addEventListener('click', async () => {
              try {
                const questionId = await window.rtr.questions.create({
                  qname: draft.qname,
                  qtext: draft.qtext,
                  qphoto: draft.hasPhoto ? draft.qphoto || null : null,
                  answerType: draft.answerType,
                  canBeSkipped: draft.canBeSkipped,
                });
                if (draft.answerType === 'multiple_choice') {
                  await window.rtr.questions.setOptions(questionId, draft.options);
                }
                allQuestions = await window.rtr.questions.list(); // refresh so the picker sees it too
                state.selectedIds.push(questionId);
                renderSelectedList();
                renderAddChooser(); // back to the minimal two-choice step for "the next question"
              } catch (err) {
                alert(`Could not create question: ${friendlyErrorMessage(err)}`);
              }
            });
            return;
          }
        }

        renderStep();
      }

      async function finishWizard() {
        const fname = wizardRoot.querySelector('#wiz-fname-2').value.trim();
        if (!fname) {
          alert('Enter a form name before saving.');
          return;
        }
        try {
          let formId = state.formId;
          if (formId) {
            await window.rtr.forms.rename(formId, fname);
          } else {
            // No admin accounts exist yet (see PROJECT_SPEC.md), so
            // there's no identity to stamp as CreatedBy — left null.
            formId = await window.rtr.forms.create({ fname, createdBy: null });
          }
          await window.rtr.forms.setQuestions(formId, state.selectedIds);
          closeWizard();
          await renderList();
        } catch (err) {
          alert(`Could not save form: ${friendlyErrorMessage(err)}`);
        }
      }

      if (state.mode === 'create') {
        renderNameStep();
      } else {
        renderQuestionsStep();
      }
    }

    await renderList();
  },
};
