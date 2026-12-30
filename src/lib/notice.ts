/**
 * The safety warning that every rider accepts before using the app (Jesse, Dec 28). What a rider accepted is saved word for word.
 * Raise `version` when something important changes: then everybody has to accept again. Leave it for a spelling fix.
 */
export const NOTICE = {
  version: 1,
  title: "This app is in Beta",
  intro: "Beta means that the app is still being tested, and it makes mistakes. Use it to plan, but check the plan yourself before you ride.",
  checkTitle: "Check before you ride",
  checks: [
    ["Fuel:", "a Refueling Point can be closed, out of fuel or not there at all. Fill up earlier if you aren't sure of the next one."],
    ["Riding time:", "the times are estimates, without your stops. Gravel, traffic, roadworks and bad weather take longer. Plan to arrive before dark."],
    ["Gravel:", "the app can miss a gravel section, or show tar as gravel. It doesn't know the condition of a road, and rain can change it within hours."],
    ["Borders:", "the app doesn't check opening hours, visas or the papers you need. Check those before you leave."],
  ],
  decide: ["On the road, you decide.", "If a road or a distance doesn't feel safe, stop or turn around, whatever the app says. Don't use the app while you ride."],
  report: 'Is something wrong or unclear? Tap "Report a problem" in My Settings or on a trip.',
  button: "I understand and accept",
};

/** The whole warning as plain text, for the record. */
export const noticeText = () => [
  NOTICE.title, NOTICE.intro, NOTICE.checkTitle, ...NOTICE.checks.map((c) => c.join(" ")), NOTICE.decide.join(" "), NOTICE.report, `[${NOTICE.button}]`,
].join("\n");
