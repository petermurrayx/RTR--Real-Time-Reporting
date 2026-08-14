// Seeds a handful of realistic sample forms/questions so there's something
// to look at on the Form Page and in the admin Forms tab. Safe to run more
// than once — skips seeding if any Forms already exist rather than
// duplicating them. Run via `npm run db:seed`.

const { getDb, closeDb } = require('.');
const questions = require('./repositories/questions');
const forms = require('./repositories/forms');

function seed() {
  getDb(); // ensure schema is applied

  const existing = forms.listForms();
  if (existing.length > 0) {
    console.log(`Skipping seed — ${existing.length} form(s) already exist.`);
    return;
  }

  const shiftNotesId = questions.createQuestion({
    qname: 'Shift Notes',
    qtext: 'Any notes from your shift?',
    answerType: 'text',
    canBeSkipped: true,
  });

  const equipmentOkId = questions.createQuestion({
    qname: 'Equipment OK',
    qtext: 'Is the equipment in working order?',
    answerType: 'multiple_choice',
    canBeSkipped: false,
  });
  questions.replaceOptionsForQuestion(equipmentOkId, ['Yes', 'No', 'Needs inspection']);

  const incidentDescriptionId = questions.createQuestion({
    qname: 'Incident Description',
    qtext: 'Describe what happened.',
    answerType: 'text',
    canBeSkipped: false,
  });

  const injuryOccurredId = questions.createQuestion({
    qname: 'Injury Occurred',
    qtext: 'Was anyone injured?',
    answerType: 'multiple_choice',
    canBeSkipped: false,
  });
  questions.replaceOptionsForQuestion(injuryOccurredId, ['Yes', 'No']);

  // Deliberately skippable: photo capture isn't implemented yet (see
  // PROJECT_SPEC.md) — this demonstrates the "coming soon" stub on the
  // Form Page without ever blocking a submission on it.
  const photoOfDamageId = questions.createQuestion({
    qname: 'Photo of Damage',
    qtext: 'Attach a photo of any damage, if applicable.',
    answerType: 'photo',
    canBeSkipped: true,
  });

  const areaInspectedId = questions.createQuestion({
    qname: 'Area Inspected',
    qtext: 'Which area did you inspect?',
    answerType: 'text',
    canBeSkipped: false,
  });

  const cleanlinessRatingId = questions.createQuestion({
    qname: 'Cleanliness Rating',
    qtext: 'Rate the cleanliness of the area.',
    answerType: 'multiple_choice',
    canBeSkipped: false,
  });
  questions.replaceOptionsForQuestion(cleanlinessRatingId, ['Excellent', 'Good', 'Fair', 'Poor']);

  const shiftFormId = forms.createForm({ fname: 'End of Shift Report', createdBy: null });
  forms.setFormQuestions(shiftFormId, [shiftNotesId, equipmentOkId]);

  const incidentFormId = forms.createForm({ fname: 'Incident Report', createdBy: null });
  forms.setFormQuestions(incidentFormId, [incidentDescriptionId, injuryOccurredId, photoOfDamageId]);

  // Reuses Equipment OK from the shift report — demonstrates that
  // questions are shared across forms, not owned by one.
  const inspectionFormId = forms.createForm({ fname: 'Facility Inspection', createdBy: null });
  forms.setFormQuestions(inspectionFormId, [areaInspectedId, cleanlinessRatingId, equipmentOkId]);

  console.log(
    'Seeded 7 questions and 3 sample forms: End of Shift Report, Incident Report, Facility Inspection.'
  );
}

seed();
closeDb();
