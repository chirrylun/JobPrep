import LegalPage from '../components/LegalPage'
import type { Section } from '../components/LegalPage'
import { CONTACT_EMAIL } from '../lib/site'

const sections: Section[] = [
  {
    h: 'What we collect',
    p: ['We only collect what we need to run JobsPrep. This comes from you, either when you answer the onboarding questions or when you use the app.'],
    ul: [
      'Account details: your email address, and your name and profile picture if you sign in with Google or GitHub.',
      'Onboarding answers: whether you are hiring, practising or want to be seen, your name, the kind of work you do, your experience level, current situation, skills, target job title, goals, timeline, preferred way of working, city or country, the pay you are hoping for or plan to offer, and a GitHub or LinkedIn link if you add one. For recruiters, this also includes company name and type, who you want to hire and how many.',
      'What you do in the app: your answers to practice questions and tests, and your scores.',
      'Newsletter sign-ups: if you subscribe in the website footer, we keep your email address and the date you signed up.',
      'Basic technical data: things your browser sends automatically, such as device type and IP address, which our hosting and database providers record in their logs.',
    ],
  },
  {
    h: 'How we use it',
    ul: [
      'To make your account and keep your answers saved.',
      'To build your practice plan and give you tests and feedback that fit you.',
      'To show your score and profile to recruiters, but only if you choose to share them.',
      'To keep JobsPrep secure, fix problems and prevent misuse.',
      'To contact you about your account or important changes.',
      'To send you the newsletter, but only if you subscribed to it. You can unsubscribe at any time.',
    ],
    after: ['We do not sell your personal information, and we do not show advertising.'],
  },
  {
    h: 'Who can see your information',
    p: ['Recruiters can only see what you choose to share with them. You decide whether your score and profile are visible, and you can change that at any time.'],
    after: [
      'We use a few companies to run the service. They handle data only to do their job for us: Supabase (our database and sign-in, with data stored in Ireland), our website host, and Google or GitHub if you use them to sign in. We may also share information if the law requires it, or to protect JobsPrep and its users from harm.',
    ],
  },
  {
    h: 'Signing in with Google or GitHub',
    p: ['When you sign in this way, Google or GitHub shares your email address, name and profile picture with us. We never see your password. We do not get access to your emails, files, repositories or anything else in those accounts.'],
  },
  {
    h: 'Information saved on your device',
    p: [
      'While you answer the onboarding questions, we save your progress in your browser so you do not lose it. Once you sign in, your answers are attached to your account and the saved copy is removed. Signing in also keeps a session in your browser so you stay logged in.',
      'We do not use advertising or tracking cookies.',
    ],
  },
  {
    h: 'Your CV and portfolio',
    p: [
      'We read your CV to fill in your profile and do not keep the file. Your device reads the text (for a scan or a photo, it reads the picture with a tool that runs in your browser, so the picture never leaves your device), and that text is sent to our service and to Google (Gemini) only to pull out your details. We do not save it. You check the details and approve them, and only those details are kept.',
      'You can add projects with links to show your work. You can edit or remove your CV details and projects at any time from your profile. Recruiters see a short preview first: your headline, a short summary and your top skills. Your work history, education and projects are shown only to recruiters on a plan that includes them, and only if you chose to be visible.',
    ],
  },
  {
    h: 'How long we keep it',
    p: [
      'We keep your information while your account is open. If you delete your account, we delete your personal information, except what we must keep for legal reasons or to prevent abuse.',
      'If you answer the onboarding questions but never create an account, we may delete those answers after a reasonable time.',
    ],
  },
  {
    h: 'Your choices and rights',
    p: [`You can ask to see the information we hold about you, correct it, delete it, or object to how we use it. You can also ask us to stop sharing your profile with recruiters. Email us at ${CONTACT_EMAIL} and we will reply as soon as we can. You also have the right to complain to your local data protection authority, such as the Nigeria Data Protection Commission.`],
  },
  {
    h: 'Where your data is stored',
    p: ['Our database is hosted in Ireland. If you use JobsPrep from another country, your information will be sent there. We use reasonable measures to protect it, but no online service can be completely secure.'],
  },
  {
    h: 'Children',
    p: ['JobsPrep is for people aged 18 and over. We do not knowingly collect information from anyone younger. If you think a child has given us information, email us and we will remove it.'],
  },
  {
    h: 'Changes to this policy',
    p: ['We may update this policy as JobsPrep grows. When we make an important change, we will tell you in the app or by email. The date at the top shows when it was last changed.'],
  },
  {
    h: 'Contact us',
    p: [`Questions about your privacy? Email ${CONTACT_EMAIL}.`],
  },
]

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="This explains what information JobsPrep collects, why we collect it, and the choices you have. We have tried to keep it short and plain."
      sections={sections}
    />
  )
}
