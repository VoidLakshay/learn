---
id: behavioural-career
title: Behavioural, Projects & Negotiation
group: Career
icon: 🗣️
summary: Structuring stories, project deep dives, conflict, failure, ownership, incidents, leadership, salary negotiation, and how the senior bar differs.
---

## How do you structure answers to behavioural questions? {mid}

### Short answer
I use a simple shape: Situation, Task, Action, Result (STAR). I keep the situation short, spend most of the time on what I personally did, and end with a result that has a number and a lesson. The goal is a 2 minute story, not a speech.

### Deep dive
Interviewers use behavioural questions to predict how you will act on the job. They are not looking for a perfect story. They look for judgement, honesty and impact.

A good split of time:
- **Situation and Task (15%)**: one or two sentences. Where, what was at stake, what was your part.
- **Action (60%)**: what you did and why. Use "I", not "we". Name the options you considered and the trade-off you chose.
- **Result (25%)**: a metric if possible. "Cut p95 from 1.8s to 400ms", "reduced support tickets by a third". If you have no metric, use a clear before and after.

Prepare 6 to 8 stories and map them to many questions. One good story (a production incident, a conflict, a project you led, a failure) can answer 3 or 4 different questions.

Example, short form: "In my internship the report page timed out for large customers (S). I was asked to fix it in a week (T). I profiled it, found an N+1 query and a missing index, added a batched query and a composite index, and added a load test (A). The page went from 12 seconds to under 1 second and the timeouts stopped (R). I learned to measure before guessing."

### Senior-level insight
- Mid-level answers talk about tasks. Senior answers talk about decisions, trade-offs and outcomes for the team or business.
- Always include one thing that went wrong or what you would do differently. It shows self-awareness.
- Do not blame people. Describe the problem, not the person.
- Practise out loud, with a timer. Spoken English needs rehearsal as much as content.

### Follow-ups interviewers ask
- What was your exact role versus the team's? (Be precise about "I" actions.)
- What would you do differently? (End each story with a lesson.)
- How did you measure the result? (Prepare a metric for each story.)
- Can you give another example? (Keep a bank of stories.)

## How would you answer "Tell me about yourself"? {mid}

### Short answer
Give a 90 second story in three parts: who you are now, how you got here with two or three proof points, and why this role fits. It is a pitch, not a life history. End by linking to the company.

### Deep dive
This is almost always the first question, so it sets the tone. Use the "present, past, future" shape.

1. **Present**: "I am a full stack engineer working mainly in TypeScript, React, Node and Postgres. I like building product features end to end."
2. **Past (proof)**: pick two or three highlights that match the job. For example: the internship where you improved performance or shipped a feature to real users, and personal projects like a RAG app, an agents project and a fact-checker that show you can build AI products from idea to working system.
3. **Future**: "I am looking for a team where I own larger parts of the product and work close to users. Your focus on X is exactly that."

Model outline you can adapt:
- "I am a software engineer who enjoys turning ideas into working products."
- "During my internship I shipped X and improved Y by Z percent."
- "Outside work I build things: a RAG app with retrieval evaluation, an agents project with tool calling and retries, and a fact-checker that scores claims against sources. These taught me how LLM apps fail in production, such as bad retrieval, cost and latency."
- "I like startup speed and product thinking, so this role looks like a good next step."

### Senior-level insight
- Tailor it. Read the job description and choose the proof points that match.
- Do not recite the CV. They have it. Tell the story behind it.
- Keep it under two minutes and stop. Let them choose where to dig.

### Follow-ups interviewers ask
- Which of those projects are you proudest of? (Leads to a project deep dive.)
- Why this career move? (See the "why leaving" question.)
- What do you want to do in five years? (Honest direction, not a script.)

## Walk me through a project you built. How do you explain architecture, decisions and trade-offs? {senior}

### Short answer
I start with the problem and the user, then draw the architecture at a high level, then go deep on two or three real decisions with the alternatives I rejected. I finish with what broke, what I measured and what I would change.

### Deep dive
Use this order so the interviewer can follow you:
1. **Problem and users**: one sentence. "A fact-checker that takes a claim and returns a verdict with sources."
2. **Constraints**: scale, latency, cost, team size, deadline.
3. **Architecture**: components and data flow in 60 seconds. Example: Next.js frontend, Node API, Postgres for claims, a vector store for retrieval, a queue for slow checks, an LLM call with structured output.
4. **Key decisions**: pick two or three. For each say: options, what I chose, why, what it cost me. Example: "I used a queue for checks because LLM calls take 5 to 20 seconds. The cost is more moving parts and the need for idempotent jobs."
5. **Hard problems**: something real. For a RAG app, chunking strategy, retrieval quality, or hallucinated citations and how you measured them.
6. **Results**: numbers. Latency, accuracy on a test set, cost per request, users.
7. **What I would change**: be honest. "I would add evaluation earlier" or "I would split the worker sooner".

Have a diagram in your head, and be ready to draw it on a whiteboard in under a minute.

### Senior-level insight
- Pick a project where you made real choices. Interviewers go deep. If you cannot defend a choice, do not claim it.
- Show you know limits: what happens at 10x load, where the single points of failure are, how you would monitor it.
- Talk about evaluation and failure modes, not only the happy path. For AI projects this is the big differentiator.

### Follow-ups interviewers ask
- Why not use X instead of Y? (Show you compared options.)
- What breaks first at 10x traffic? (Name the bottleneck and the fix.)
- How did you test it? (Unit, integration, evals.)
- What was the hardest bug? (Have one real story ready.)

## Tell me about a time you failed or made a serious mistake. {senior}

### Short answer
Pick a real mistake with real cost, own it without excuses, explain how you fixed it and what process you changed so it cannot happen the same way again. The lesson matters more than the mistake.

### Deep dive
Interviewers want to see ownership, learning and honesty. Fake failures ("I work too hard") hurt you.

Outline:
- **What happened**: facts only. "I ran a migration that locked a large table in production for four minutes."
- **Impact**: be specific. Who was affected, for how long.
- **Your part**: "I did not test the migration against production-sized data."
- **Fix**: what you did that day. Rolled back, communicated, restored.
- **Prevention**: the system change. "We added a migration review checklist, a staging copy with realistic data, and a lock timeout setting."
- **Result**: the same class of mistake did not happen again.

Model story for a junior-to-mid developer: "In my project I shipped a change that called the LLM inside a loop without limits. In testing it was fine, but one long input produced hundreds of calls and burned my API budget in an hour. I added a max call limit, a per-user budget, and a cost dashboard. Now every agent loop has a step limit by default."

### Senior-level insight
- A senior answer includes a process or tooling change, not only a personal promise to be careful.
- Avoid stories where the failure was someone else's fault.
- Do not pick something trivial or something that shows a dangerous habit, like skipping tests on purpose.

### Follow-ups interviewers ask
- How did you tell your manager? (Early and plainly.)
- What would you do differently now? (Name the concrete step.)
- Have you seen the same mistake in someone else? (Show how you coached, not blamed.)

## Tell me about a conflict with a teammate or manager. {senior}

### Short answer
I describe a real disagreement, show I tried to understand their view first, used data or a small experiment to move forward, and kept the relationship healthy. The outcome should be better for the product, not a win for me.

### Deep dive
Conflict questions test emotional maturity. A bad answer sounds like "they were wrong and I proved it".

Steps you can show:
1. **Understand**: ask questions. What is their goal and constraint? Often the conflict is two different goals, like speed versus safety.
2. **Separate people from the problem**: talk about the options, not the person.
3. **Use evidence**: a benchmark, a prototype, a user complaint, an incident review.
4. **Escalate gently**: if still stuck, take it to a shared decision-maker with both options written down, not as a complaint.
5. **Close the loop**: thank them, follow up after the decision.

Model outline: "A teammate wanted to build our own queue system. I wanted to use RabbitMQ. I asked what they were worried about. They feared operational load. We wrote a one-page comparison with cost, risk and time. We ran a two day spike with RabbitMQ and the managed option. The team chose managed RabbitMQ. Later he told me he liked that we decided with data."

### Senior-level insight
- Show you can disagree without damage. Seniors are trusted because they stay calm and fair.
- It is fine if you were partly wrong. Saying "I changed my mind" is a strong signal.
- With a manager, show you raised the concern privately and clearly, then supported the decision.

### Follow-ups interviewers ask
- What if the other person never agreed? (Disagree and commit, next question.)
- How did the relationship look after? (Healthy, ideally better.)
- What would you do differently? (Talk earlier.)

## Tell me about a time you disagreed with a decision but had to commit anyway. {senior}

### Short answer
I make my case once, clearly, with data. If the decision-maker chooses differently, I commit fully, help it succeed and agree on a way to check the result later. Disagree and commit means real support, not quiet resistance.

### Deep dive
Why teams need this: debate has a cost. After a fair hearing, the team must move together. A senior engineer keeps strong opinions loosely held.

What good looks like:
- **Before the decision**: write down your concern, the risk and your alternative. Keep it short. Make sure the decider understood it.
- **After the decision**: no "I told you so", no half-effort. Put your energy into reducing the risk you pointed out.
- **Make it testable**: agree on a signal. "If p95 passes 500ms or the queue backlog grows for a week, we revisit."
- **Know the limits**: you do not commit silently on safety, security or legal problems. Those you escalate.

Model outline: "Our lead chose to ship a feature with a simple polling approach instead of websockets. I thought polling would not scale. I shared numbers on expected load. He decided speed mattered more for the launch. I implemented polling with a clean interface so we could swap later. At launch it was fine, and we moved to server-sent events two months later when traffic grew."

### Senior-level insight
- The best answers show the work you did to make the decision succeed.
- Make clear when you would not commit: ethical, security, or data-loss risks.
- Show you can also be the person who was right to disagree, without arrogance.

### Follow-ups interviewers ask
- What if you were proven right? (Stay humble, fix forward.)
- When would you refuse to commit? (Safety and trust issues.)
- How do you make sure your voice is heard? (Written, early, data based.)

## Tell me about a time you took ownership or went beyond your scope. {senior}

### Short answer
I pick a story where I saw a problem nobody owned, fixed it or drove it to an owner, and the result helped users or the team. I make clear I did not ignore my main work or step on others.

### Deep dive
Ownership means caring about the outcome, not only the ticket. Signals interviewers look for:
- You noticed the problem yourself.
- You checked with the right people before acting.
- You finished it, including docs, tests and monitoring.
- You measured the result.

Model outline for an internship story: "Our deploy process was manual and people were afraid of Fridays. It was not my task. I asked my mentor if I could try. I wrote a script and later a CI pipeline that ran tests and deployed to staging. I documented it and showed the team in a 15 minute demo. Deploy time dropped from about 40 minutes to 8, and the team started deploying more often."

How to show you stayed balanced: "I did it in about two afternoons, after finishing my sprint tasks, and I agreed it with my manager first."

### Senior-level insight
- Ownership at senior level also means owning outcomes after the launch: alerts, on-call, user feedback.
- Do not present hero stories where you did everything alone. Show how you pulled others in.
- Beware of scope creep. Good owners ask, align and then act.

### Follow-ups interviewers ask
- How did you decide it was worth your time? (Impact versus cost.)
- Did anyone push back? (Show alignment skills.)
- How did you make it last after you left it? (Docs, automation, handover.)

## How do you mentor junior developers? {senior}

### Short answer
I help juniors grow by giving them real tasks with the right level of stretch, reviewing code with kindness and clear reasons, and teaching them how to debug instead of giving answers. I measure success by how independent they become.

### Deep dive
Practical habits:
- **Pairing**: sit with them for the first hour of a hard task, then let them drive. Ask "what have you tried?" first.
- **Code review as teaching**: explain the why. "This query runs once per row, so it grows with the data. A batch query avoids that." Mark nits as nits.
- **Right-sized tasks**: slightly above their comfort zone, with a clear definition of done.
- **Teach debugging**: reproduce, isolate, hypothesise, verify. Share how you think, not only the answer.
- **Safe to fail**: they should feel able to say "I am stuck" early.
- **Visibility**: let them present their work in the team meeting so others see their value.

If you have little formal mentoring experience, use honest examples: helping a fellow intern, explaining a codebase to a new joiner, writing a setup guide, reviewing a friend's pull request, or answering questions in an open source repo.

Model outline: "A new intern struggled with async bugs. I did not fix them. I paired for two sessions, showed how to log the order of events, and gave him a small checklist. Two weeks later he found a race condition himself and fixed it."

### Senior-level insight
- Seniors multiply the team. Documentation, good review comments and examples scale better than one-to-one answers.
- Balance speed and teaching. Sometimes you must fix it fast, then explain after.
- Give feedback early, in private, with a concrete example and a next step.

### Follow-ups interviewers ask
- How do you handle someone who does not improve? (Clear expectations, support, then manager.)
- How do you review code from a junior differently? (More context, fewer but important comments.)
- How do you avoid doing their work for them? (Ask questions, set boundaries.)

## How do you handle ambiguity and prioritise when everything is urgent? {senior}

### Short answer
I clarify the goal and the user problem first, break the work into small steps that reduce risk, and make assumptions explicit. For priorities, I compare impact and effort and share the trade-off with stakeholders instead of silently picking.

### Deep dive
**Ambiguity**:
1. Ask what success looks like. "What number moves if this works?"
2. List unknowns and assumptions. Write them down.
3. Do the riskiest or least known part first, with a spike or prototype, time boxed to a day or two.
4. Ship a thin slice and get feedback.
5. Share progress often so wrong assumptions are found early.

**Prioritising**:
- Rank by impact on users or revenue, urgency (is there a real deadline), effort, and risk of doing nothing.
- A simple framework: impact divided by effort. Or "must, should, could".
- Say no with an alternative: "I can do A by Friday or A and B by next Wednesday. Which do you prefer?"
- Protect time for production health. Incidents and security come first.

Model outline from a startup mindset: "We had three requests in one week: a customer demo feature, a slow dashboard and a bug in billing. I asked the product owner for the deadline of each. Billing bug first because it touched money. Then the demo feature in a reduced scope. The dashboard I scheduled and told the stakeholder the date."

### Senior-level insight
- Seniors reduce uncertainty for others. They turn "vague idea" into "a plan with a first milestone".
- Say what you will not do. It is part of prioritising.
- Reprioritise in the open. Surprises damage trust more than delays.

### Follow-ups interviewers ask
- What if the stakeholders disagree on priority? (Escalate with a clear trade-off.)
- How do you decide when to stop researching? (Time box.)
- Tell me about a project with unclear requirements. (Use a real story.)

## How do you estimate work, and how do you push back on an unrealistic deadline? {senior}

### Short answer
I break work into small pieces, estimate each as a range, add time for unknowns and testing, and share the range with the confidence level. When a deadline is unrealistic, I do not just say no. I show what fits, what the risk is and offer options on scope, time or people.

### Deep dive
**Estimating**:
- Split into tasks of about one to three days. Small tasks are easier to estimate.
- Give a range: "3 to 6 days, most likely 4." Wide ranges are honest where uncertainty is high.
- Include code review, tests, deployment, and integration with others. These are often forgotten.
- Compare to similar past work. Track your own estimate versus actual to improve.
- For high uncertainty, do a spike first and estimate after.

**Pushing back**:
1. Understand why the date matters (a launch, a contract, a conference).
2. Show your breakdown and what drives the number.
3. Offer options: cut scope (ship the core first), move the date, add help (with a warning that adding people late can slow a project), or accept risk explicitly.
4. Agree on checkpoints. "If the spike on the payment provider fails by Wednesday, we revisit."

Model line: "I cannot promise all four features by the 15th. I can ship login and checkout by the 15th with high confidence, and reports by the 22nd. If reports must be on the 15th, we should drop the export feature."

### Senior-level insight
- Never hide a slipping date. Tell people early, with a new forecast.
- Estimates are not promises, but commitments are. Be clear which one you are giving.
- Pushing back well is a trust skill: you say yes often, and when you say no, people listen.

### Follow-ups interviewers ask
- What if the manager insists anyway? (Make risk explicit, then commit to the best plan.)
- How do you handle a project that is already late? (Re-scope, communicate, cut.)
- How accurate are your estimates? (Mention tracking.)

## How do you handle receiving critical feedback? {mid}

### Short answer
I listen without defending, ask for a concrete example, thank the person, and decide on one or two actions. Then I follow up to show progress. Feedback is cheap information about how I am seen.

### Deep dive
Steps:
1. **Listen first**. Do not explain or argue in the moment. Take notes.
2. **Clarify**: "Can you give me a recent example? What would good look like?"
3. **Reflect**: sometimes feedback is fully right, sometimes partly. Look for the true part.
4. **Act**: pick one or two changes, small and visible.
5. **Close the loop**: a week or a month later, "I tried X, was it better?"

Model story: "In a code review my lead said my pull requests were too big and hard to review. At first I thought the work belonged together. After asking, I saw reviewers waited days. I started splitting changes into small steps behind feature flags. Review time fell from about two days to a few hours, and my lead noticed."

Also show you give feedback: "I try to share feedback the same way I like to receive it: early, specific and about the work."

### Senior-level insight
- Seniors ask for feedback before it is offered. "What is one thing I could do better in design reviews?"
- Do not take feedback as a threat to identity. Treat it like a bug report.
- Be careful with the "my biggest weakness" trap. Choose a real, fixable weakness and show the steps you take.

### Follow-ups interviewers ask
- What if you disagree with the feedback? (Ask for examples, test the claim, respond calmly.)
- How do you give hard feedback? (Private, specific, with impact and a suggestion.)
- What was your last piece of feedback? (Have a fresh answer ready.)

## Why are you leaving your current role, and why do you want this company? {mid}

### Short answer
Talk about what you are moving toward, not what you are running from. Be honest and positive about the past, and be specific about this company: product, problem space, technology and team.

### Deep dive
**Why leaving**: pick a true reason that is about growth. For example: "I learned a lot in my internship. I want more ownership and to work on a product with real users and scale." Never criticise the old team or manager. Interviewers assume you will say the same about them later.

**Why this company**: be specific. Generic praise sounds weak. Do homework:
- Product: use it, and have one honest observation or idea.
- Problem: why is it hard and interesting? "Real-time collaboration at scale", "reliable LLM features for finance".
- Tech: connect to your skills. "You use Postgres, Redis and queues, which I enjoy working with."
- People and culture: engineering blog posts, talks, open source, how they ship.

**Why this role**: link your strengths to their needs. "You need someone who can build AI features end to end. I built a RAG app and an agents project and learned how they fail in practice."

Model outline: "I enjoyed my internship and shipped real features. Now I want to own bigger parts of a product and learn from stronger engineers. Your team is small, ships weekly and works on X, which I find exciting. I think I can help with the AI features quickly."

### Senior-level insight
- Avoid money as the main reason, even if it matters. It can be part of a larger story.
- Show you want to stay and grow, not just try something new.
- If you were laid off or left quickly, state it plainly and move on to what you learned.

### Follow-ups interviewers ask
- What would make you leave this job? (Honest, not threatening.)
- What are you looking for in your next team? (Learning, ownership, mentors.)
- What other companies are you talking to? (Honest and brief, no names needed.)

## How do you lead without formal authority? {senior}

### Short answer
I lead through clarity, credibility and care. I write down the problem and a proposal, get early input from the people affected, make it easy for others to say yes, and give credit widely. People follow work that is useful, not a title.

### Deep dive
Tools that work without authority:
- **Written proposals**: a short design doc or RFC with problem, options, recommendation, risks. It turns opinions into a discussion about facts.
- **Build trust first**: deliver small wins, review others' work quickly, help during incidents.
- **Align on the "why"**: link the change to the team's goals, not your preference.
- **Pilot**: a small proof of concept lowers the cost of agreeing. "Let us try this on one service for two weeks."
- **Share credit and ownership**: let others lead parts. A good change is stronger if many people own it.
- **Be patient**: change takes time. Keep communication regular.

Model story: "Our team had flaky tests, and everybody complained. I measured it: 14 percent of CI runs failed for non-code reasons. I made a short doc with the top five causes, fixed the worst one, and asked two teammates to take one each. We added a flaky test quarantine rule. Failures dropped to under 3 percent in a month. I was not the lead, but the team adopted the rule."

### Senior-level insight
- Staff and senior roles are judged on influence across teams. Show a story with more than one team.
- Disagree publicly with ideas, not people. Agree privately where possible.
- Know when to escalate. Influence is not the same as avoiding managers.

### Follow-ups interviewers ask
- What if someone refuses to adopt your idea? (Understand their concern, pilot, or accept.)
- How do you get buy-in from a skeptic? (Data, small trial, listen.)
- What is the difference between leading and managing? (Direction and trust versus assignment and accountability.)

## Tell me about a production incident you handled. {senior}

### Short answer
I tell it in order: what the user impact was, how we detected it, how we mitigated first and then found the cause, what the root cause was and what we changed afterwards. I keep my own role clear and focus on mitigation before diagnosis.

### Deep dive
Outline:
1. **Impact and detection**: "Checkout errors rose to 8 percent for 20 minutes. An alert on error rate fired."
2. **Mitigate first**: roll back, turn off a feature flag, scale up, or shed load. Stop the bleeding before you understand everything.
3. **Investigate**: recent deploys, dashboards, logs, traces. Form hypotheses, test them one by one.
4. **Communicate**: a clear status update every 15 to 30 minutes, an incident lead, one place for updates.
5. **Root cause**: be specific. "A new query without an index caused connection pool exhaustion."
6. **Follow-up**: blameless postmortem, action items with owners: alerts, tests, runbooks, safer deploys.

If you do not have a production incident from a job, use an honest alternative: a bug in a personal project with real users, a staging outage, or a thought-through example from your RAG app, such as a provider outage that made every request hang. Say clearly that it was a smaller scale, and focus on the method: timeouts, retries, a fallback response and an alert.

### Senior-level insight
- Do not only tell the heroic debugging. Tell what you changed so the next incident is shorter.
- Say what you did not know and how you handled uncertainty.
- Blameless culture matters: talk about systems that allowed the mistake.

### Follow-ups interviewers ask
- How did you decide to roll back versus fix forward? (Risk and time to recover.)
- How would you have detected it sooner? (Better alerts, SLOs.)
- How do you run an incident? (See the incident and postmortem question in the scenarios section.)

## How do you negotiate salary and handle competing offers? {senior}

### Short answer
I research the market range, let the company name a number first when possible, and give a range based on my research with my target near the lower-middle of it. I negotiate the full package, stay friendly and honest, and use competing offers as facts, never as threats.

### Deep dive
**Preparation**:
- Research with public salary data, peers and recruiters. Know your minimum, your target and your dream number.
- Know your alternatives. The best leverage is a good alternative, not a clever sentence.

**Anchoring**:
- The first number often shapes the final one. If asked early, you can say: "I would like to learn more about the role and level first. What range have you budgeted?"
- If you must give a number, give a range where the bottom is a number you are happy with: "Based on my research, I am looking at 18 to 22 for this level." Anchor high but believable.

**Negotiating**:
- When you get an offer, thank them, show interest, and ask for time: "Can I get back to you by Friday?"
- Ask for more with a reason: scope, market data, other offers. "I am excited about this. Given the scope and my other offer at X, can you get closer to Y?"
- Look at the whole package: base, bonus, equity (and its vesting and strike or refresh terms), joining bonus, notice period buyout, learning budget, remote policy, level and title.
- Level matters: a higher level raises the pay band for years.

**Competing offers**:
- Be truthful. Do not invent offers. Do not play companies against each other aggressively.
- Tell each company your timeline. Ask for deadline extensions politely.

### Senior-level insight
- Negotiation is normal and expected. Polite, prepared requests rarely damage an offer.
- Get the final offer in writing before resigning.
- At startups, equity is uncertain. Ask about the number of shares, total share count, vesting, and last valuation to judge it.

### Follow-ups interviewers ask
- What are your salary expectations? (Range with research, flexible on package.)
- What if they cannot meet your number? (Ask for non-cash items or a review date.)
- What if you have no other offers? (Use market data and your value.)

## What questions should you ask the interviewer? And how does the senior behavioural bar differ from mid-level? {senior}

### Short answer
Ask questions that show you think about impact, quality and growth: how the team ships, what success looks like in six months, the biggest technical challenge. At senior level, interviewers expect scope, judgement, influence and ownership of outcomes, not just good execution of tasks.

### Deep dive
**Good questions to ask**:
- "What does success look like in this role after six months?"
- "What is the biggest technical or product challenge the team faces right now?"
- "How do you deploy, and how often? What happens when something breaks at night?"
- "How are technical decisions made and documented?"
- "How do you handle tech debt versus new features?"
- "What do you wish you had known when you joined?"
- "How does the team give feedback and support growth?"

Avoid: questions you can answer from the website, and questions only about leave and perks in the first round.

**How the bar differs**:

| Area | Mid-level | Senior |
|---|---|---|
| Scope | A feature or ticket | A system or cross-team outcome |
| Ambiguity | Needs a clear spec | Defines the problem and the plan |
| Decisions | Picks a good solution | Weighs trade-offs, documents, and owns results |
| Influence | Works well in a team | Raises the team: reviews, mentoring, standards |
| Failure | Learns from mistakes | Changes the system and process to prevent them |
| Communication | Reports status | Aligns stakeholders, says no with options |

So for the same story, a mid answer says "I fixed the bug". A senior answer says "I found the cause, put a mitigation in place, led the review, and added an alert and a test so the whole class of bug is covered".

### Senior-level insight
- Your questions are part of the interview. They show how you think about the job.
- Listen to answers about on-call, deploy pain and code quality. They tell you if you want this job.
- Treat the interview as two-sided. You are also choosing.

### Follow-ups interviewers ask
- What would you want to change in your first 90 days? (Learn, deliver a small win, then improve.)
- What kind of manager do you work best with? (Clear, honest, with examples.)
- What are you not good at yet? (Real gap and your plan to close it.)
