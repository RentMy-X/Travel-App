import type { Metadata } from "next";
import { CONTACT_EMAIL as EMAIL, TEST_EMAIL } from "@/lib/contact";

export const metadata: Metadata = { title: "Privacy", description: "What the trip planner keeps about riders, why, and how to have it deleted." };


const H = ({ children }: { children: React.ReactNode }) => <h2 className="mt-7 text-[23px] leading-tight font-bold tracking-tight">{children}</h2>;
const List = ({ children }: { children: React.ReactNode }) => <ul className="list-disc space-y-1.5 pl-5 marker:text-sea">{children}</ul>;
const Rows = ({ rows }: { rows: [string, string][] }) => (
  <dl>{rows.map(([t, d]) => <div key={t} className="border-t border-line py-2.5"><dt className="font-bold">{t}</dt><dd>{d}</dd></div>)}</dl>
);

/**
 * What riders are told about their details. Open to everybody. Jesse approved the wording on Dec 28: change it when the app starts
 * to keep something else, or uses another outside service, and change the date with it.
 */
export default function Privacy() {
  return (
    <main className="mx-auto -mb-28 max-w-xl space-y-3 px-5 pt-7 pb-[calc(56px+env(safe-area-inset-bottom))] text-[17px] leading-normal break-words">
      <h1 className="text-[40px] leading-none font-extrabold tracking-tight">Privacy</h1>
      <p className="text-muted">What is kept about you, why, and how to have it deleted. Last changed: 31 December 2026</p>

      <section className="space-y-2 rounded-2xl bg-sand p-4">
        <h2 className="h2">In short</h2>
        <List>
          <li>Your details are only used to run the app and the beta test.</li>
          <li>They are never sold, and there are no adverts or advertising trackers.</li>
          <li>Other riders can&apos;t see your trips.</li>
          <li>An AI assistant helps me with the messages. It tells you that it&apos;s an AI.</li>
          <li>You can ask what is kept about you, and have it deleted, at any time.</li>
        </List>
      </section>

      <H>Who is responsible</H>
      <p>Jesse Rowe runs this app and is responsible for your details. For any question or request about them, write to <b>{EMAIL}</b>.</p>

      <H>When you sign up for the test</H>
      <p>The app counts how often the sign-up page is opened from each country, with nothing that says who you are.</p>
      <p>The sign-up form asks for your name, whether I may contact you on WhatsApp or by email, your WhatsApp number if you use it, your email address, where you live, your bike, whether you&apos;ll be touring in January or February 2027, and whether you use Android or iPhone. The Facebook group is optional.</p>
      <p>Your answers are only used to choose testers, to contact them about the test on WhatsApp or by email, and to count how many riders live in each country. If a test version comes to the Google Play Store, the email address is also used to give Android riders access to it. The answers aren&apos;t shared with other riders or other companies for their own use. Signing up is your choice, but without these answers I can&apos;t invite you.</p>
      <p>The answers are kept in Google Forms, with a copy in the app that only an admin can open.</p>

      <H>When we message on WhatsApp or by email</H>
      <p>My AI assistant, called Carrie, helps me with the test. Carrie is Claude, an AI made by the company Anthropic.</p>
      <List>
        <li><b>What it does:</b> it sends invitations and welcome messages for me, and it reads and answers the private messages and emails that testers send me about the test. If you have a trip planned, it may also write to you first: to help you plan it in the app, just before you leave, and after you&apos;re back. For that it uses the dates you give in our chat. It answers questions about using the app. Complaints, promises, and anything about money or personal matters wait for me.</li>
        <li><b>What it sees:</b> our private chat with its pictures and voice messages, or our emails about the test, your sign-up answers, and what admins see in the app. The assistant turns voice messages into text, and deletes its copy of the recording afterwards.</li>
        <li><b>If you don&apos;t want this:</b> say so in our chat or by email. From then on, the assistant leaves your messages to me.</li>
      </List>
      <p>Once you have joined, your name, and your number if you use WhatsApp, are saved in my Google Contacts, so that I know who is writing.</p>
      <p>If you use WhatsApp, you also get a link to the WhatsApp group for testers. Joining it is your choice. The other members can then see your number and your WhatsApp name. You can leave the group at any time.</p>

      <H>When you use the app</H>
      <Rows rows={[
        ["Your login", "Your name, email address and password. The email address is for logging in, and to contact you about the app and the beta test. If a test version comes to the Google Play Store, it is also used to give Android riders access to it. The password is stored scrambled, so nobody can read it."],
        ["The safety warning", "When you accepted it, and the exact wording you accepted. It shows that you knew what the app can't do."],
        ["Your trips", "Where and when you travel, your routes and overnight stops, your bikes, riding level, packing lists and notes. The app needs these to plan your trip."],
        ["Tips you share", "The place, the time, what you wrote and your photo, if you add one. Location details hidden in the photo are removed."],
        ["How the app is used", "On which days you opened it, and how many trip PDFs you made. Admins see a total for all riders together, and how long ago each rider last opened the app. That shows who may need help, or has stopped using it."],
        ["The beta test", "Whether you planned a trip, on which days you said you rode, your feedback on each of those days, and your answers to the questionnaires. If an admin takes a day off the count, the app keeps the reason. The app also keeps whether you opened a day's route on the day itself, and whether you saved its GPX file. This shows who gets the 6 free months, and what to improve. Those have a limited number of places per country, so the app also keeps whether you have one."],
        ["Problems you report", "What you write, the screen you were on and your type of phone. You send it yourself, with your own WhatsApp or email, and it is only used to solve the problem."],
      ]} />

      <H>Your location</H>
      <p>The app only uses your phone&apos;s location if you allow it, and only while the app is open.</p>
      <List>
        <li><b>When you search for a place,</b> your location is used to list the closest places first. It goes to the map service with your search, but the app doesn&apos;t save it. If you don&apos;t allow location, a rough guess from your internet connection is used.</li>
        <li><b>When you add a tip on the spot,</b> your position is saved with that tip.</li>
        <li><b>When a tip still needs details,</b> your phone checks whether you&apos;re riding, so that the app doesn&apos;t disturb you. That check stays on your phone.</li>
      </List>
      <p>The app doesn&apos;t record where you ride.</p>

      <H>Who can see what</H>
      <List>
        <li><b>Other riders</b> see your tips, and what you said about tar or gravel roads, once an admin has approved them. Your name isn&apos;t shown.</li>
        <li><b>Admins</b> see your sign-up answers, your name and email address, the country you live in, when you joined, how long ago you last opened the app, and when you accepted the safety warning. When you add a tip, or say that a road is tar or gravel, admins see your name with it, and how many of yours were approved and declined. For the beta test they also see whether you planned a trip, on which days you rode, whether you opened the route on those days, and your feedback. The app doesn&apos;t show them your trips.</li>
        <li><b>If you agree with or dispute a tip,</b> other riders only see the totals. Admins see your name and your answer.</li>
        <li><b>If an admin asks you something about a tip,</b> only admins see your answer. The question and the answer are kept.</li>
        <li><b>My AI assistant</b> sees what admins see, and our private WhatsApp chat or emails.</li>
        <li><b>Whoever looks after the database</b> could technically open everything in it, except passwords. That is only done to fix a problem or to answer a request from you.</li>
      </List>

      <H>Services the app needs</H>
      <p>These companies and organisations do part of the work. The map and weather services get places and dates, but not your name, email or phone number.</p>
      <Rows rows={[
        ["Supabase and Vercel", "Store the app's data and run the app, both in Ireland. Like any website host, Vercel also sees technical details such as your internet (IP) address."],
        ["Google Forms and Google Contacts", "Your sign-up answers. Once you have joined, also your name and number."],
        ["WhatsApp", "The messages between us, and the group for testers."],
        ["Gmail", `Our emails about the test, if you use email instead of WhatsApp. They come from ${TEST_EMAIL}.`],
        ["Anthropic", "The company behind Claude, my AI assistant. It processes what the assistant reads and writes, and it is based in the United States."],
        ["Geoapify", "Maps, routes, fuel stops and place searches."],
        ["OpenStreetMap services", "Used when Geoapify doesn't answer. If map pictures come from there, OpenStreetMap also sees your IP address."],
        ["MET Norway and Open-Meteo", "The weather for places on your trip."],
      ]} />
      <p>A route only goes to a navigation app if you put it there yourself. That app then has its own privacy rules.</p>
      <p>This means that your details are stored and used outside South Africa. Ireland has strict privacy law of its own, the European GDPR. Other services may work from other countries.</p>

      <H>How long it is kept</H>
      <List>
        <li><b>Sign-up answers, if you don&apos;t join the test:</b> deleted by 31 March 2027.</li>
        <li><b>Sign-up answers, if you do join:</b> kept until the test is over and any 6 free months have been arranged, then deleted.</li>
        <li><b>The country you live in:</b> if you join, it is kept with your account and deleted with it. When your sign-up answers are deleted, only a total per country remains, with nothing in it that says who you are.</li>
        <li><b>Your name and number in my contacts:</b> deleted together with your sign-up answers, unless we already knew each other or you want to stay in touch.</li>
        <li><b>Our WhatsApp messages and emails:</b> kept until you ask me to delete them.</li>
        <li><b>Your account and trips, and the days you opened the app:</b> kept until you delete them. The daily totals, such as how many riders used the app, stay without names.</li>
        <li><b>Your acceptance of the safety warning:</b> kept with your account, and deleted with it.</li>
        <li><b>Your riding days and feedback from the beta test:</b> kept with your account, and deleted with it.</li>
        <li><b>Backups:</b> a copy of the app&apos;s data is made every day, in case something goes wrong. What you delete can stay in those copies for up to 7 days.</li>
      </List>

      <H>Deleting your details</H>
      <p>In the app, go to My Settings, then Your account, to delete your login, trips and bikes. This can&apos;t be undone. Tips that were already approved stay for other riders, without a link to you.</p>
      <p>Your sign-up answers, your number in my contacts and our WhatsApp messages and emails are separate from your account. Ask for those to be deleted at <b>{EMAIL}</b>.</p>

      <H>What stays on your phone</H>
      <p>One cookie keeps you logged in, for up to a year. The phone also keeps a trip you haven&apos;t finished filling in, how far you are on today&apos;s ride, and tips that wait for signal. Logging out clears this.</p>

      <H>Your rights</H>
      <p>You can ask to see what is kept about you, have it corrected or deleted, or object to how it is used. Write to <b>{EMAIL}</b>.</p>
      <p>Not happy with the answer? You can complain to South Africa&apos;s Information Regulator: <a href="https://inforegulator.org.za/complaints/" className="font-semibold text-sea-dark underline">inforegulator.org.za</a>, enquiries@inforegulator.org.za, 010 023 5200, Woodmead North Office Park, 54 Maxwell Drive, Woodmead, Johannesburg, 2191.</p>

      <H>If you live in Europe or the UK</H>
      <List>
        <li><b>Why your details are used:</b> you asked to join the test and to use the app, and I have a fair interest in improving it and in showing that you were warned about safety. Your location is only used with your permission.</li>
        <li><b>Your extra rights:</b> you can take back a permission, ask me to pause using your details, and get a copy of what you gave in a file. It&apos;s free, and you get an answer within one month.</li>
        <li><b>Where they go:</b> the app&apos;s data is stored in Ireland, and I see it from South Africa. The EU and the UK haven&apos;t decided that South African law protects your details as well as theirs does, so it may be harder to use your rights here.</li>
        <li><b>Complaints:</b> you can go to the privacy authority of your own country, listed at <a href="https://www.edpb.europa.eu/about-edpb/our-members_en" className="font-semibold text-sea-dark underline">edpb.europa.eu</a>, or in the UK to <a href="https://ico.org.uk/make-a-complaint/" className="font-semibold text-sea-dark underline">ico.org.uk</a>.</li>
      </List>

      <H>If this page changes</H>
      <p>The date at the top changes with it. Testers hear about any important change on WhatsApp or by email.</p>
    </main>
  );
}
