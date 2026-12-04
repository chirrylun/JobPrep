import LegalPage from '../components/LegalPage'
import type { Section } from '../components/LegalPage'
import { CONTACT_EMAIL } from '../lib/site'

const sections: Section[] = [
  {
    h: 'Agreeing to these terms',
    p: ['By using JobsPrep or creating an account, you agree to these terms and to our Privacy Policy. If you do not agree, please do not use JobsPrep.'],
  },
  {
    h: 'What JobsPrep is',
    p: ['JobsPrep helps people practise for job interviews and take tests, and helps recruiters and companies send tests and see how candidates score. We are still building JobsPrep, so features may change, be added or be removed.'],
  },
  {
    h: 'Your account',
    ul: [
      'You must be 18 or older to use JobsPrep.',
      'Give us true and current information, and keep your sign-in details to yourself.',
      'You are responsible for what happens under your account. Tell us quickly if you think someone else is using it.',
      'You can only have accounts for yourself. Do not pretend to be someone else.',
    ],
  },
  {
    h: 'What you share',
    p: [
      'You own the content you add to JobsPrep, such as your answers, profile details and any interview questions you submit. You give us permission to store it, show it and use it to run and improve JobsPrep. This includes showing your profile and scores to recruiters, but only the way you have chosen.',
      'Only share things you have the right to share. Do not post confidential material from an employer or an interview you agreed to keep private.',
    ],
  },
  {
    h: 'Using JobsPrep properly',
    p: ['Please do not:'],
    ul: [
      'give false information, or cheat or get others to take tests for you when a test is meant to be your own work,',
      'copy, scrape or resell tests, questions or other people\'s information,',
      'harass, spam or discriminate against other users,',
      'try to break, overload or get around the security of JobsPrep,',
      'use JobsPrep for anything illegal.',
    ],
    after: ['We may remove content or suspend accounts that break these rules.'],
  },
  {
    h: 'Tests and scores',
    p: ['Tests and scores are a guide. They are not a promise that you will be hired, and they are not a full picture of a person. Recruiters make their own decisions, and we are not responsible for them.'],
  },
  {
    h: 'If you are a recruiter or company',
    ul: [
      'Use candidate information only to consider people for jobs, and keep it private.',
      'Do not copy candidate information to other places, sell it, or use it for marketing.',
      'Be honest about who you are and what the job is.',
      'Follow the laws that apply to hiring, including not discriminating.',
      'Contact candidates respectfully, and stop if they ask you to.',
    ],
  },
  {
    h: 'Our content',
    p: ['JobsPrep, its design, questions and software belong to us or the people who license them to us. You may use them to practise or to hire through JobsPrep, but you may not copy or sell them.'],
  },
  {
    h: 'Other services',
    p: ['JobsPrep works with other services, such as Google and GitHub for sign-in. Their own terms apply when you use them, and we are not responsible for them.'],
  },
  {
    h: 'Cost',
    p: ['JobsPrep is not charging for use at the moment. If we add paid features, we will tell you the price clearly before you are charged.'],
  },
  {
    h: 'Ending your account',
    p: [`You can stop using JobsPrep at any time and ask us to delete your account at ${CONTACT_EMAIL}. We can suspend or close accounts that break these terms or put others at risk.`],
  },
  {
    h: 'No guarantees',
    p: ['We work hard to keep JobsPrep running well, but we provide it "as is" and "as available". We cannot promise it will always be free of errors or interruptions, or that it will get you a job or a hire.'],
  },
  {
    h: 'Limit of our responsibility',
    p: ['As far as the law allows, JobsPrep and the people behind it are not responsible for losses that come from using it, such as lost opportunities, lost income or indirect damages. Nothing in these terms removes rights you have under the law that cannot be removed.'],
  },
  {
    h: 'Changes to these terms',
    p: ['We may update these terms as JobsPrep changes. If we make an important change, we will tell you in the app or by email. Using JobsPrep after that means you accept the new terms.'],
  },
  {
    h: 'Which law applies',
    p: ['These terms are governed by the laws of the Federal Republic of Nigeria. If we cannot settle a dispute together, the courts of Nigeria will handle it.'],
  },
  {
    h: 'Contact us',
    p: [`Questions about these terms? Email ${CONTACT_EMAIL}.`],
  },
]

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="These are the rules for using JobsPrep. We have written them in plain language so they are easy to follow."
      sections={sections}
    />
  )
}
