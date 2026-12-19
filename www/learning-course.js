/* Ksri — C1 & C2 English course (local only, works offline).
   Rendered by the Learning hub in app.js (openLearningHub).
   Eleven modules: the first four teach C1 speaking, ten
   lessons each; the next two teach C1 and C2 US vocabulary,
   five lessons each; Module 7 teaches articulation and
   confident speaking in ten lessons, Module 8 tells ten
   great-speaker stories in ten lessons, Module 9 teaches
   interview speaking in ten lessons, Module 10 teaches daily
   conversation in ten lessons, and Module 11 teaches
   advanced writing in ten lessons. Every lesson teaches six
   expressions or vocabulary items, a model dialogue you can
   listen to and shadow (or, for story lessons, the full story
   text you can listen to), a speaking practice task, and one
   takeaway. Progress lives in localStorage under
   ksri_learning_progress — a map of completed lesson ids.
   Lesson ids carry the c1- or c2- prefix, so this course
   starts clean at 0 of 100 even if an older course was
   completed; the original 90 ids and their order are
   unchanged, so existing progress carries over. Content is
   authored reference material; levels are approximate. */
window.KSRI_LEARNING_COURSE = {
  stages: [
    {
      id: 'c1-foundations', title: 'Module 1 — C1 Speaking Foundations', subtitle: 'Fluency, linking & structure',
      lessons: [
        {
          id: 'c1-fluency-linking', title: 'Fluency & Linking Words',
          intro: 'Link your ideas smoothly and keep talking without long pauses.',
          items: [
            { term: 'On top of that, …', meaning: 'Adding a strong extra point.', example: 'On top of that, the new system is cheaper to run.' },
            { term: 'What’s more, …', meaning: 'Adding an even stronger point.', example: 'What’s more, our users asked for this exact feature.' },
            { term: 'Having said that, …', meaning: 'Adding a contrast after agreeing.', example: 'Having said that, the cost is still a worry.' },
            { term: 'As a matter of fact, …', meaning: 'Adding a surprising or correcting fact.', example: 'As a matter of fact, sales rose even before the launch.' },
            { term: 'In other words, …', meaning: 'Saying the same thing more simply.', example: 'In other words, we need more time, not more people.' },
            { term: 'Let me put it this way…', meaning: 'Rephrasing your point more clearly.', example: 'Let me put it this way: if we wait, we lose the client.' }
          ],
          dialogue: { title: 'Linking ideas in a team update', scene: 'Sara updates the team on the launch, linking each point to the next.',
            lines: [
              { who: 'Sara', text: 'The launch is on track. On top of that, testing finished early.' },
              { who: 'David', text: 'That’s good news. What’s more, the client approved the design?' },
              { who: 'Sara', text: 'Yes. Having said that, the budget is tight this month.' },
              { who: 'David', text: 'As a matter of fact, finance offered us a small buffer.' },
              { who: 'Sara', text: 'Perfect. In other words, we can go ahead as planned.' },
              { who: 'David', text: 'Let me put it this way: we launch on the 20th, no excuses.' }
            ] },
          practice: { task: 'Speak for 60 seconds: describe your last project, linking every sentence with a linking word.', tips: ['Use a different linker for each sentence.', 'If you pause, say “let me think” — never stay silent.', 'Record yourself and count your linkers.'] },
          takeaway: 'Fluency is not speed — it is linking one idea to the next without a gap.'
        },
        {
          id: 'c1-structuring-answers', title: 'Structuring a Spoken Answer',
          intro: 'Give answers with a clear shape: point, reason, example, point.',
          items: [
            { term: 'First of all, …', meaning: 'Starting a structured answer.', example: 'First of all, the data says our users want speed.' },
            { term: 'The way I see it, …', meaning: 'Opening your view before the reason.', example: 'The way I see it, we should hire first and train later.' },
            { term: 'The reason is simple: …', meaning: 'Giving a clear reason.', example: 'The reason is simple: the old tool keeps breaking.' },
            { term: 'To give you an example, …', meaning: 'Making your point concrete.', example: 'To give you an example, last month we lost two days to it.' },
            { term: 'And finally, …', meaning: 'Signalling your last point.', example: 'And finally, the cost is lower than the old contract.' },
            { term: 'So, all in all, …', meaning: 'Closing your answer with a summary.', example: 'So, all in all, the new tool saves us time and money.' }
          ],
          dialogue: { title: 'A structured answer in a meeting', scene: 'Arjun answers Priya’s question about the new tool.',
            lines: [
              { who: 'Priya', text: 'Arjun, why should we switch tools now?' },
              { who: 'Arjun', text: 'First of all, the data says our users want speed.' },
              { who: 'Priya', text: 'Go on.' },
              { who: 'Arjun', text: 'The reason is simple: the old tool keeps breaking. To give you an example, last month we lost two days to it.' },
              { who: 'Priya', text: 'And the cost?' },
              { who: 'Arjun', text: 'And finally, the new tool is cheaper. So, all in all, we save time and money.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer “Why should we hire more engineers?” with point, reason, example, point.', tips: ['Say your point in the first sentence.', 'Use “to give you an example” before your evidence.', 'Close with “so, all in all” and repeat your point.'] },
          takeaway: 'A spoken answer needs a shape — point, reason, example, point — or listeners lose the thread.'
        },
        {
          id: 'c1-stress-intonation', title: 'Sentence Stress & Intonation',
          intro: 'Stress the key words and let your voice rise and fall — that is what makes English clear.',
          items: [
            { term: 'Stress the new information.', meaning: 'Say the important word louder and slower.', example: 'We need it by FRIDAY — not next week.' },
            { term: 'Rise at the end of a yes/no question.', meaning: 'Your voice goes up to ask.', example: 'Are you coming with us?' },
            { term: 'Fall at the end of a statement.', meaning: 'Your voice goes down to sound sure.', example: 'We launch on Monday. That is final.' },
            { term: 'Pause before the important point.', meaning: 'A short silence makes people listen.', example: 'The result was… surprising.' },
            { term: 'Chunk your speech into phrases.', meaning: 'Speak in short groups of words, not one long run.', example: 'First, we check the data. Then, we decide.' },
            { term: 'Say the contrast word louder.', meaning: 'Stress the word that changes the meaning.', example: 'I said TUESDAY, not Thursday.' }
          ],
          dialogue: { title: 'Practising stress with a colleague', scene: 'Lena coaches Tom on saying the deadline clearly.',
            lines: [
              { who: 'Lena', text: 'Say it again — stress the new information. We need it by FRIDAY.' },
              { who: 'Tom', text: 'We need it by Friday — not next week.' },
              { who: 'Lena', text: 'Better. Now pause before the important point.' },
              { who: 'Tom', text: 'The result was… surprising. The client said yes.' },
              { who: 'Lena', text: 'Good. And remember to fall at the end of a statement — sound sure.' },
              { who: 'Tom', text: 'We launch on Monday. That is final.' }
            ] },
          practice: { task: 'Read this aloud three times, stressing a different word each time: “I didn’t say we should delay the launch.”', tips: ['Notice how the meaning changes with each stress.', 'Record yourself and listen for the rise and fall.', 'Pause for one second before your key point.'] },
          takeaway: 'In English, what you stress matters as much as what you say.'
        },
        {
          id: 'c1-opinions-nuance', title: 'Giving Opinions with Nuance',
          intro: 'At C1, opinions are rarely black and white — show the shades.',
          items: [
            { term: 'Broadly speaking, …', meaning: 'Giving a general view, not a detail.', example: 'Broadly speaking, the plan works — the details need care.' },
            { term: 'To my mind, …', meaning: 'A softer, more thoughtful “in my opinion”.', example: 'To my mind, quality matters more than speed here.' },
            { term: 'There’s a lot to be said for …', meaning: 'Saying something has real merit.', example: 'There’s a lot to be said for keeping the old design.' },
            { term: 'I’m inclined to think …', meaning: 'You lean towards a view, but stay open.', example: 'I’m inclined to think we should wait one more week.' },
            { term: 'On balance, …', meaning: 'After weighing both sides.', example: 'On balance, the risk is worth taking.' },
            { term: 'It’s not so much X as Y.', meaning: 'Correcting the real issue.', example: 'It’s not so much the price as the timing that worries me.' }
          ],
          dialogue: { title: 'A nuanced view on remote work', scene: 'Tom and Lena discuss the new remote-work policy.',
            lines: [
              { who: 'Tom', text: 'Should we go fully remote?' },
              { who: 'Lena', text: 'Broadly speaking, yes — but the details need care.' },
              { who: 'Tom', text: 'To my mind, new joiners suffer most without an office.' },
              { who: 'Lena', text: 'There’s a lot to be said for that. I’m inclined to think a hybrid week works best.' },
              { who: 'Tom', text: 'It’s not so much the office as the mentoring that matters.' },
              { who: 'Lena', text: 'Exactly. On balance, two office days a week is the right call.' }
            ] },
          practice: { task: 'Speak for 60 seconds: give your view on “AI in the workplace”, using three hedged opinions.', tips: ['Start with “broadly speaking” or “to my mind”.', 'Use “I’m inclined to think” instead of “I think”.', 'End with “on balance” and your final call.'] },
          takeaway: 'C1 opinions are shaded, not shouted — hedge, weigh, then decide.'
        },
        {
          id: 'c1-agreeing-disagreeing', title: 'Agreeing & Disagreeing Politely',
          intro: 'Disagree without a fight — agree first, then add your concern.',
          items: [
            { term: 'I see your point, but …', meaning: 'Acknowledging, then disagreeing.', example: 'I see your point, but the timeline is too tight.' },
            { term: 'I’m not entirely convinced.', meaning: 'A polite way to doubt.', example: 'I’m not entirely convinced the new design will convert better.' },
            { term: 'I couldn’t agree more.', meaning: 'Strong, warm agreement.', example: 'We need more testing. — I couldn’t agree more.' },
            { term: 'That’s a fair point, and …', meaning: 'Accepting the point, then building on it.', example: 'That’s a fair point, and it’s why we need a pilot first.' },
            { term: 'I take your point, however …', meaning: 'Formal disagreement.', example: 'I take your point, however the cost worries me.' },
            { term: 'Let’s agree to disagree — for now.', meaning: 'Parking a disagreement politely.', example: 'Let’s agree to disagree — for now — and check the data.' }
          ],
          dialogue: { title: 'A polite disagreement', scene: 'David and Sara disagree about the launch date.',
            lines: [
              { who: 'David', text: 'I think we should launch in June.' },
              { who: 'Sara', text: 'I see your point, but the app still has bugs.' },
              { who: 'David', text: 'The bugs are minor, though.' },
              { who: 'Sara', text: 'That’s a fair point, and it’s why I want a full test pass first.' },
              { who: 'David', text: 'I’m not entirely convinced we need it.' },
              { who: 'Sara', text: 'Let’s agree to disagree — for now — and check the test results on Friday.' }
            ] },
          practice: { task: 'Speak for 60 seconds: disagree politely with “We should cut all meetings to 15 minutes.”', tips: ['Open with “I see your point, but…”.', 'Give one reason, then offer a middle ground.', 'Never say “you’re wrong” — disagree with the idea, not the person.'] },
          takeaway: 'Disagree with the idea, never the person — and always offer a middle ground.'
        },
        {
          id: 'c1-active-listening', title: 'Active Listening & Responding',
          intro: 'Show you are listening — paraphrase, check, and respond to what was actually said.',
          items: [
            { term: 'Am I right in thinking …?', meaning: 'Checking you heard right.', example: 'Am I right in thinking the deadline moved to Friday?' },
            { term: 'So what you’re saying is …', meaning: 'Paraphrasing the other person.', example: 'So what you’re saying is we need a bigger team.' },
            { term: 'That makes sense — and …', meaning: 'Showing you followed, then adding.', example: 'That makes sense — and it explains the delay.' },
            { term: 'Mm-hm, go on.', meaning: 'Encouraging the speaker to continue.', example: 'Mm-hm, go on — I’m listening.' },
            { term: 'Just to be clear, …', meaning: 'Checking a detail before you reply.', example: 'Just to be clear, do you mean the whole project or just phase one?' },
            { term: 'I hear you — let’s come back to that.', meaning: 'Acknowledging, then parking a point.', example: 'I hear you — let’s come back to that after the demo.' }
          ],
          dialogue: { title: 'Checking understanding in a handover', scene: 'Meera hands over a project to Rahul and checks he has it right.',
            lines: [
              { who: 'Meera', text: 'So, the handover: the client wants the dashboard by Thursday.' },
              { who: 'Rahul', text: 'Am I right in thinking the dashboard — not the report — is due by Thursday?' },
              { who: 'Meera', text: 'Exactly. Just to be clear, the report can wait until next week.' },
              { who: 'Rahul', text: 'So what you’re saying is dashboard first, report second.' },
              { who: 'Meera', text: 'That makes sense — and it gives us room to test.' },
              { who: 'Rahul', text: 'I hear you — let’s come back to the report after Thursday.' }
            ] },
          practice: { task: 'Speak for 60 seconds: a friend explains a problem — paraphrase it back twice before you give any advice.', tips: ['Start with “am I right in thinking…?”', 'Paraphrase before you advise.', 'Say “just to be clear” once to check a detail.'] },
          takeaway: 'Listening is visible — paraphrase what you heard before you reply.'
        },
        {
          id: 'c1-connected-speech', title: 'Connected Speech & Natural Pronunciation',
          intro: 'Sound natural by linking words together — English is spoken in chunks, not one word at a time.',
          items: [
            { term: 'gonna', meaning: '“Going to” in fast, natural speech.', example: 'I’m gonna send the draft tonight.' },
            { term: 'wanna', meaning: '“Want to” in fast, natural speech.', example: 'Do you wanna review it first?' },
            { term: 'kind of', meaning: 'Softening, almost.', example: 'I’m kind of stuck on the design.' },
            { term: 'sort of', meaning: 'Softening, approximately.', example: 'It sort of works, but it’s slow.' },
            { term: 'What d’you…?', meaning: 'Linked “what do you…?”', example: 'What d’you think of the new plan?' },
            { term: 'Dunno', meaning: 'Casual “I don’t know” — with friends, not in a formal meeting.', example: 'Dunno yet — let me check.' }
          ],
          dialogue: { title: 'Chatting naturally over coffee', scene: 'Tom and Lena talk about the new office.',
            lines: [
              { who: 'Tom', text: 'What d’you think of the new office?' },
              { who: 'Lena', text: 'It’s kind of nice, sort of bright and open.' },
              { who: 'Tom', text: 'I’m gonna miss the old place, though.' },
              { who: 'Lena', text: 'Wanna grab lunch there one last time?' },
              { who: 'Tom', text: 'Dunno yet — let me check my calendar.' },
              { who: 'Lena', text: 'Fair enough. Kind of sad, really — five years there.' }
            ] },
          practice: { task: 'Speak for 60 seconds: describe your morning using three linked forms — gonna, kind of, what d’you.', tips: ['Link words together — don’t pronounce each word separately.', 'Use “kind of” and “sort of” to soften, not to fill every gap.', 'Record yourself and listen for the links.'] },
          takeaway: 'Natural speech links words together — practise in chunks, not word by word.'
        },
        {
          id: 'c1-natural-fillers', title: 'Natural Fillers & Buying Time',
          intro: 'Fillers keep you talking while you think — the good ones sound confident, not hesitant.',
          items: [
            { term: 'Well, …', meaning: 'Buying a second to think.', example: 'Well, that depends on the budget.' },
            { term: 'Let me think…', meaning: 'An honest pause that holds the floor.', example: 'Let me think… yes, Tuesday works.' },
            { term: 'You know, …', meaning: 'Inviting the listener to share your view.', example: 'You know, I think we should wait a week.' },
            { term: 'The thing is, …', meaning: 'Introducing the real point.', example: 'The thing is, the client changed the brief.' },
            { term: 'Actually, …', meaning: 'Correcting yourself gently.', example: 'Actually, the meeting is at three, not two.' },
            { term: 'I mean, …', meaning: 'Clarifying what you just said.', example: 'I mean, it works — it’s just slow.' }
          ],
          dialogue: { title: 'Buying time in a tough call', scene: 'Priya is asked a surprise question on a client call.',
            lines: [
              { who: 'Client', text: 'Can you deliver by Friday?' },
              { who: 'Priya', text: 'Well, that depends on the design sign-off.' },
              { who: 'Client', text: 'And if it signs off today?' },
              { who: 'Priya', text: 'Let me think… yes, Friday is possible.' },
              { who: 'Client', text: 'Good. Any risks?' },
              { who: 'Priya', text: 'The thing is, the test window is short. I mean, we’ll make it — but it’ll be tight.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer “Should we launch now or wait?” — use three different fillers while you think.', tips: ['Use “well” or “let me think” instead of silence.', 'Never fill with “um” five times in a row — vary it.', 'A short pause is fine — a filler just holds your turn.'] },
          takeaway: 'A good filler buys you time and keeps your turn — silence hands it away.'
        },
        {
          id: 'c1-clarifying-questions', title: 'Asking Clarifying Questions',
          intro: 'Ask before you answer — a good clarifying question saves a wrong answer.',
          items: [
            { term: 'Could you clarify what you mean by …?', meaning: 'Asking for a sharper definition.', example: 'Could you clarify what you mean by “done”?' },
            { term: 'Do you mean … or …?', meaning: 'Offering two readings.', example: 'Do you mean the app, or the website?' },
            { term: 'Sorry, did you say …?', meaning: 'Checking a word you half-heard.', example: 'Sorry, did you say the 15th or the 50th?' },
            { term: 'Just to double-check, …', meaning: 'Confirming before you act.', example: 'Just to double-check, this goes to all clients?' },
            { term: 'What exactly do you need from me?', meaning: 'Pinning down the ask.', example: 'What exactly do you need from me by Friday?' },
            { term: 'Could you give me an example?', meaning: 'Making the abstract concrete.', example: 'Could you give me an example of what “fast” means here?' }
          ],
          dialogue: { title: 'Clarifying a vague brief', scene: 'Arjun asks Priya to pin down a vague request.',
            lines: [
              { who: 'Priya', text: 'Can you make the report better?' },
              { who: 'Arjun', text: 'Could you clarify what you mean by “better”?' },
              { who: 'Priya', text: 'Shorter. And clearer.' },
              { who: 'Arjun', text: 'Do you mean shorter text, or fewer pages?' },
              { who: 'Priya', text: 'Both, really. Just to double-check — one page?' },
              { who: 'Arjun', text: 'Could you give me an example of a report you liked? Then I’ll know exactly what you want.' }
            ] },
          practice: { task: 'Speak for 60 seconds: your manager says “improve the process” — ask three clarifying questions before you answer.', tips: ['Ask “what exactly do you need” first.', 'Offer two readings: “do you mean X or Y?”', 'End with “could you give me an example?”'] },
          takeaway: 'Ask before you answer — one clarifying question beats ten minutes of guessing.'
        },
        {
          id: 'c1-turn-taking', title: 'Turn-Taking in Conversation',
          intro: 'Take your turn, hold it, and hand it back — smooth turn-taking is what makes talk feel easy.',
          items: [
            { term: 'Can I just come in here?', meaning: 'Joining a conversation politely.', example: 'Can I just come in here? I think I have the answer.' },
            { term: 'Sorry to interrupt, but …', meaning: 'Cutting in without sounding rude.', example: 'Sorry to interrupt, but the client just called.' },
            { term: 'Bear with me a second…', meaning: 'Holding the floor briefly.', example: 'Bear with me a second — I’m almost done.' },
            { term: 'To go back to what you said earlier…', meaning: 'Returning to a parked point.', example: 'To go back to what you said earlier — you’re right about the cost.' },
            { term: 'What do you think?', meaning: 'Handing the turn to someone else.', example: 'That’s my view — what do you think?' },
            { term: 'Anyway, …', meaning: 'Moving the conversation on.', example: 'Anyway, let’s get back to the launch plan.' }
          ],
          dialogue: { title: 'Taking turns in a busy meeting', scene: 'Sara and David discuss the budget without talking over each other.',
            lines: [
              { who: 'Sara', text: 'The budget is tight this quarter.' },
              { who: 'David', text: 'Can I just come in here? I think we can save on travel.' },
              { who: 'Sara', text: 'Go on.' },
              { who: 'David', text: 'Bear with me a second — the flights alone are half the spend.' },
              { who: 'Sara', text: 'To go back to what you said earlier — you’re right, travel is the problem. What do you think, Priya?' },
              { who: 'Priya', text: 'Anyway, let’s agree: we cut travel, keep the launch.' }
            ] },
          practice: { task: 'Speak for 60 seconds: in a group chat, take a turn, hold it with “bear with me a second”, then hand it over with “what do you think?”', tips: ['Ask “can I just come in here?” before you jump in.', 'Hold your turn with one sentence, then finish.', 'Hand it back with a question, not a full stop.'] },
          takeaway: 'Conversation is a relay — take your turn, hold it briefly, then pass it on.'
        }
      ]
    },
    {
      id: 'c1-work', title: 'Module 2 — Speaking at Work', subtitle: 'Meetings, calls & clients',
      lessons: [
        {
          id: 'c1-leading-discussion', title: 'Leading a Discussion',
          intro: 'Chair a discussion so every voice is heard and it ends with a decision.',
          items: [
            { term: 'Let’s kick things off.', meaning: 'Starting the discussion.', example: 'Let’s kick things off — we have five items today.' },
            { term: 'Could we hear from everyone?', meaning: 'Inviting quiet people to speak.', example: 'Could we hear from everyone before we decide?' },
            { term: 'To keep us on track, …', meaning: 'Bringing the discussion back.', example: 'To keep us on track, let’s park that topic for later.' },
            { term: 'Let’s bring it back to the main point.', meaning: 'Refocusing after a side-track.', example: 'Let’s bring it back to the main point — the launch date.' },
            { term: 'So, where does that leave us?', meaning: 'Asking for a decision.', example: 'So, where does that leave us — June or July?' },
            { term: 'Let’s put it to a vote.', meaning: 'Deciding by voting.', example: 'We can’t agree — let’s put it to a vote.' }
          ],
          dialogue: { title: 'Chairing the launch discussion', scene: 'Priya chairs the launch planning discussion.',
            lines: [
              { who: 'Priya', text: 'Let’s kick things off. First item: the launch date.' },
              { who: 'Arjun', text: 'I think the 20th is too soon.' },
              { who: 'Priya', text: 'To keep us on track, let’s park the date and discuss the scope first.' },
              { who: 'Meera', text: 'Could we hear from everyone? Rahul, what do you think?' },
              { who: 'Rahul', text: 'The 20th works if testing starts Monday.' },
              { who: 'Priya', text: 'So, where does that leave us? Launch on the 20th, testing from Monday.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a meeting, invite two quiet people to speak, and close with a decision.', tips: ['Use “could we hear from…” to invite people by name.', 'Park off-topic points instead of arguing them.', 'End by saying where the decision leaves you.'] },
          takeaway: 'A good chair keeps time, invites every voice, and ends with a decision.'
        },
        {
          id: 'c1-presenting-confidence', title: 'Presenting with Confidence',
          intro: 'How to present so people listen — and remember.',
          items: [
            { term: 'Today, I’ll walk you through…', meaning: 'Opening a presentation.', example: 'Today, I’ll walk you through our results.' },
            { term: 'The key takeaway is…', meaning: 'The main point to remember.', example: 'The key takeaway is: growth is up, costs are flat.' },
            { term: 'As you can see from this slide, …', meaning: 'Pointing to data.', example: 'As you can see from this slide, sales doubled.' },
            { term: 'Let me give you an example.', meaning: 'Making a point concrete.', example: 'Let me give you an example from last month.' },
            { term: 'To wrap up, …', meaning: 'Closing the presentation.', example: 'To wrap up, we need your approval by Friday.' },
            { term: 'Happy to take questions.', meaning: 'Inviting the audience.', example: 'That’s the plan — happy to take questions.' }
          ],
          dialogue: { title: 'Presenting the quarter', scene: 'Sara presents the quarterly results.',
            lines: [
              { who: 'Sara', text: 'Today, I’ll walk you through the quarterly results.' },
              { who: 'David', text: 'As you can see from this slide, sales rose twelve percent.' },
              { who: 'Lena', text: 'Let me give you an example — the south region doubled.' },
              { who: 'Tom', text: 'The key takeaway is growth, but support is stretched.' },
              { who: 'Sara', text: 'Exactly. To wrap up, we need two hires and your approval.' },
              { who: 'David', text: 'Happy to take questions — yes, Tom?' }
            ] },
          practice: { task: 'Speak for 60 seconds: present one result from your work — open, give one number, one example, and close with an ask.', tips: ['Open with “today, I’ll walk you through…”.', 'Say the key takeaway before the detail, not after.', 'End with an ask, then stop talking.'] },
          takeaway: 'Present in threes: one story, one number, one ask — then stop talking.'
        },
        {
          id: 'c1-handling-questions', title: 'Handling Tough Questions',
          intro: 'A tough question is not an attack — pause, answer what you can, promise the rest.',
          items: [
            { term: 'That’s a fair question.', meaning: 'Buying a second to think, warmly.', example: 'That’s a fair question — let me think about the numbers.' },
            { term: 'To be honest, I don’t have the exact figure.', meaning: 'Admitting a gap without losing trust.', example: 'To be honest, I don’t have the exact figure — I’ll confirm by email.' },
            { term: 'What I can say is…', meaning: 'Answering the part you can answer.', example: 'What I can say is the launch is on track.' },
            { term: 'If I understand you correctly, …', meaning: 'Checking the question before answering.', example: 'If I understand you correctly, you’re asking about the cost?' },
            { term: 'Let me come back to that.', meaning: 'Parking a question you can’t answer now.', example: 'Let me come back to that — I want to give you the right number.' },
            { term: 'The short answer is yes.', meaning: 'Answering directly, then adding detail.', example: 'The short answer is yes — and here’s why.' }
          ],
          dialogue: { title: 'Tough questions after a presentation', scene: 'Sara takes questions after presenting the plan.',
            lines: [
              { who: 'Tom', text: 'What happens if the vendor slips again?' },
              { who: 'Sara', text: 'That’s a fair question. What I can say is we now have a backup vendor.' },
              { who: 'Tom', text: 'And the exact cost of the delay?' },
              { who: 'Sara', text: 'To be honest, I don’t have the exact figure — let me come back to that by email.' },
              { who: 'Tom', text: 'So, are we still on track?' },
              { who: 'Sara', text: 'The short answer is yes — and the backup plan is already in place.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer “Why did the project fail?” without blaming anyone.', tips: ['Start with “that’s a fair question”.', 'Admit what you don’t know — then say what you will do.', 'Give the short answer first, detail second.'] },
          takeaway: 'A tough question is not an attack — pause, answer what you can, and promise the rest.'
        },
        {
          id: 'c1-summarising-closing', title: 'Summarising & Closing',
          intro: 'A meeting is only finished when everyone leaves knowing who does what, by when.',
          items: [
            { term: 'To sum up, …', meaning: 'Starting your summary.', example: 'To sum up: design by Friday, code by Monday.' },
            { term: 'The main points were…', meaning: 'Listing what mattered.', example: 'The main points were the date, the budget and the owners.' },
            { term: 'So, to recap, …', meaning: 'Repeating the key decisions.', example: 'So, to recap, we launch on the 20th with two owners.' },
            { term: 'The action points are…', meaning: 'Saying who does what.', example: 'The action points are: Meera on design, Arjun on testing.' },
            { term: 'Let’s agree on next steps.', meaning: 'Closing with a plan.', example: 'Let’s agree on next steps before we finish.' },
            { term: 'Thanks, everyone — same time next week?', meaning: 'Closing warmly with a next meeting.', example: 'Thanks, everyone — same time next week?' }
          ],
          dialogue: { title: 'Closing the weekly review', scene: 'Priya closes the team’s weekly review.',
            lines: [
              { who: 'Priya', text: 'To sum up, the week went well — testing is ahead of plan.' },
              { who: 'Arjun', text: 'The main points were the launch date and the budget.' },
              { who: 'Priya', text: 'So, to recap, we launch on the 20th. The action points are: Meera on design, Arjun on testing.' },
              { who: 'Meera', text: 'And the vendor call?' },
              { who: 'Priya', text: 'Let’s agree on next steps: I’ll call them tomorrow.' },
              { who: 'Priya', text: 'Thanks, everyone — same time next week?' }
            ] },
          practice: { task: 'Speak for 60 seconds: summarise a meeting you were in this week — decisions, owners, next steps.', tips: ['Start with “to sum up” and keep it under five sentences.', 'Name an owner for every action point.', 'End with the next step and its date.'] },
          takeaway: 'A meeting is only finished when everyone leaves knowing who does what, by when.'
        },
        {
          id: 'c1-small-talk-networking', title: 'Small Talk & Networking',
          intro: 'Friendly conversation that builds work relationships.',
          items: [
            { term: 'How’s your week going?', meaning: 'A friendly opener.', example: 'How’s your week going? Busy?' },
            { term: 'What brings you here today?', meaning: 'Asking why someone came.', example: 'What brings you here today — the keynote?' },
            { term: 'That’s interesting — tell me more.', meaning: 'Showing real interest.', example: 'You work in robotics? That’s interesting — tell me more.' },
            { term: 'We should stay in touch.', meaning: 'Saying you’d like to keep contact.', example: 'Great talking to you — we should stay in touch.' },
            { term: 'By the way, …', meaning: 'Adding a point casually.', example: 'By the way, we’re hiring a designer — know anyone?' },
            { term: 'It was great catching up.', meaning: 'A warm goodbye.', example: 'It was great catching up — let’s do coffee next week.' }
          ],
          dialogue: { title: 'First chat at a conference', scene: 'Kiran and Lena meet before a keynote.',
            lines: [
              { who: 'Kiran', text: 'Hi, I’m Kiran. What brings you here today?' },
              { who: 'Lena', text: 'The keynote on AI. How’s your week going?' },
              { who: 'Kiran', text: 'Busy, but good. What do you do?' },
              { who: 'Lena', text: 'I run product at a fintech. That’s interesting — tell me more about your work.' },
              { who: 'Kiran', text: 'By the way, we’re hiring a designer — know anyone?' },
              { who: 'Lena', text: 'I do, actually. It was great catching up — we should stay in touch.' }
            ] },
          practice: { task: 'Speak for 60 seconds: introduce yourself to a stranger at a conference and keep the chat going.', tips: ['Open with “what brings you here today?”', 'Follow every answer with “tell me more”.', 'Close with “we should stay in touch” and one concrete next step.'] },
          takeaway: 'Small talk is not small — ask questions, listen, and trade one useful detail.'
        },
        {
          id: 'c1-giving-feedback', title: 'Giving Feedback Out Loud',
          intro: 'Feedback lands when it is specific, kind, and said to the person — not about them.',
          items: [
            { term: 'One thing that worked really well was …', meaning: 'Starting with specific praise.', example: 'One thing that worked really well was your opening.' },
            { term: 'You might want to consider …', meaning: 'A gentle suggestion.', example: 'You might want to consider a shorter intro.' },
            { term: 'What I’d love to see more of is …', meaning: 'Asking for more of a strength.', example: 'What I’d love to see more of is your stories.' },
            { term: 'The tricky part is …', meaning: 'Naming the hard bit kindly.', example: 'The tricky part is the ending — it trails off a bit.' },
            { term: 'Have you thought about …?', meaning: 'Suggesting without ordering.', example: 'Have you thought about opening with the result?' },
            { term: 'Overall, …', meaning: 'Summing up fairly.', example: 'Overall, it was strong — just tighten the ending.' }
          ],
          dialogue: { title: 'Feedback after a presentation', scene: 'Sara gives David feedback on his pitch.',
            lines: [
              { who: 'Sara', text: 'One thing that worked really well was your opening story.' },
              { who: 'David', text: 'Thanks — I was nervous about that.' },
              { who: 'Sara', text: 'The tricky part is the ending — it trails off a bit.' },
              { who: 'David', text: 'Have you thought about how to fix it?' },
              { who: 'Sara', text: 'You might want to consider ending with the number — the 30% saving.' },
              { who: 'David', text: 'Overall, then — strong start, tighter end. I can do that.' }
            ] },
          practice: { task: 'Speak for 60 seconds: give feedback on a colleague’s talk — one strength, one suggestion, one summary.', tips: ['Start with something specific that worked.', 'Use “you might want to consider” — never “you should”.', 'Close with “overall” and one clear next step.'] },
          takeaway: 'Good feedback is specific, kind, and ends with a next step.'
        },
        {
          id: 'c1-handling-interruptions', title: 'Handling Interruptions',
          intro: 'Interruptions happen — handle them calmly, finish your point, and keep the room with you.',
          items: [
            { term: 'If I could just finish…', meaning: 'Holding your turn politely.', example: 'If I could just finish — the number is the key point.' },
            { term: 'Hang on, let me finish this point.', meaning: 'A firmer hold.', example: 'Hang on, let me finish this point, then I’ll take questions.' },
            { term: 'Sorry, I was just saying…', meaning: 'Returning to your point.', example: 'Sorry, I was just saying the budget is the blocker.' },
            { term: 'Good point — hold that thought.', meaning: 'Parking an interruption kindly.', example: 'Good point — hold that thought, I’ll come to it.' },
            { term: 'Let me come back to you on that.', meaning: 'Deferring without dismissing.', example: 'Let me come back to you on that after the demo.' },
            { term: 'One at a time, please.', meaning: 'Calming a noisy room.', example: 'One at a time, please — I want to hear everyone.' }
          ],
          dialogue: { title: 'Interrupted mid-presentation', scene: 'Arjun keeps his pitch on track despite two interruptions.',
            lines: [
              { who: 'Arjun', text: 'The new plan saves us 20% —' },
              { who: 'Rahul', text: 'Is that real, though?' },
              { who: 'Arjun', text: 'Good point — hold that thought, I’ll come to it.' },
              { who: 'Arjun', text: 'As I was saying, the 20% comes from the new tool.' },
              { who: 'Meera', text: 'What about training costs?' },
              { who: 'Arjun', text: 'Let me come back to you on that after the demo — one at a time, please.' }
            ] },
          practice: { task: 'Speak for 60 seconds: present an idea while a friend interrupts you twice — hold your turn both times.', tips: ['Say “if I could just finish” and keep going.', 'Park the interruption: “good point — hold that thought”.', 'Stay calm — your voice sets the room’s temperature.'] },
          takeaway: 'An interruption is a test of calm — hold your turn, park the point, carry on.'
        },
        {
          id: 'c1-running-qa', title: 'Running a Q&A Session',
          intro: 'A good Q&A is hosted, not survived — invite questions, answer in parts, and close cleanly.',
          items: [
            { term: 'Great question — let me take that in two parts.', meaning: 'Structuring a big answer.', example: 'Great question — let me take that in two parts: cost, then timing.' },
            { term: 'I’ll come back to that.', meaning: 'Parking a question for later.', example: 'I’ll come back to that once we’ve seen the demo.' },
            { term: 'Does that answer your question?', meaning: 'Checking the asker is satisfied.', example: 'Does that answer your question, or shall I go deeper?' },
            { term: 'Anyone else?', meaning: 'Inviting more questions.', example: 'Anyone else? Don’t be shy.' },
            { term: 'Let me make sure I’ve understood the question…', meaning: 'Checking before answering.', example: 'Let me make sure I’ve understood the question — you’re asking about the price?' },
            { term: 'That’s one for after the session.', meaning: 'Deferring a long one.', example: 'That’s one for after the session — let’s grab a coffee.' }
          ],
          dialogue: { title: 'Hosting the Q&A', scene: 'Priya fields questions after her product demo.',
            lines: [
              { who: 'Priya', text: 'Thanks — anyone else? Yes, Arjun?' },
              { who: 'Arjun', text: 'Does it work offline?' },
              { who: 'Priya', text: 'Let me make sure I’ve understood the question — offline mode, no internet?' },
              { who: 'Arjun', text: 'Exactly.' },
              { who: 'Priya', text: 'Great question — let me take that in two parts: reading works offline, syncing doesn’t. Does that answer your question?' },
              { who: 'Arjun', text: 'It does. And the price?' },
              { who: 'Priya', text: 'That’s one for after the session — let’s grab a coffee.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer three questions about your project — take one in two parts, park one, and check “does that answer your question?”', tips: ['Check the question before you answer it.', 'Take big answers in two parts.', 'Close every answer by checking the asker is happy.'] },
          takeaway: 'Host the Q&A — check the question, answer in parts, and always check it landed.'
        },
        {
          id: 'c1-presenting-data', title: 'Presenting Data & Numbers',
          intro: 'Numbers only land when you round them, compare them, and tell people what they mean.',
          items: [
            { term: 'The key figure here is …', meaning: 'Pointing at the one number that matters.', example: 'The key figure here is 30% — that’s our saving.' },
            { term: 'This is up 20% on last quarter.', meaning: 'Comparing with the past.', example: 'Sign-ups are up 20% on last quarter.' },
            { term: 'Roughly speaking, …', meaning: 'Rounding for spoken clarity.', example: 'Roughly speaking, that’s one user in three.' },
            { term: 'As you can see from the chart, …', meaning: 'Guiding the eye.', example: 'As you can see from the chart, the blue line is us.' },
            { term: 'That’s about double what we expected.', meaning: 'Making scale vivid.', example: 'That’s about double what we expected — in a good way.' },
            { term: 'To put that in context, …', meaning: 'Giving the number meaning.', example: 'To put that in context, that’s our best month ever.' }
          ],
          dialogue: { title: 'Presenting the numbers', scene: 'Meera walks Rahul through the quarterly results.',
            lines: [
              { who: 'Meera', text: 'The key figure here is 30% — that’s our cost saving.' },
              { who: 'Rahul', text: 'That’s big. What drove it?' },
              { who: 'Meera', text: 'Sign-ups are up 20% on last quarter. Roughly speaking, that’s one user in three.' },
              { who: 'Rahul', text: 'And the chart?' },
              { who: 'Meera', text: 'As you can see from the chart, the blue line is us — that’s about double what we expected.' },
              { who: 'Rahul', text: 'To put that in context — best month ever?' },
              { who: 'Meera', text: 'Exactly. Our best month ever.' }
            ] },
          practice: { task: 'Speak for 60 seconds: present three numbers from your work — round them, compare them, and say what they mean.', tips: ['Round every number — “roughly 30%”, not 29.7%.', 'Always compare: “up on last quarter”.', 'End with what the number means, not the number itself.'] },
          takeaway: 'In speech, a number needs a comparison and a meaning — otherwise it is just noise.'
        },
        {
          id: 'c1-conference-calls', title: 'Speaking on Conference Calls',
          intro: 'Calls hide your face, so your voice must do the work — check the line, speak clearly, and hand over cleanly.',
          items: [
            { term: 'Can everyone hear me?', meaning: 'Checking the line first.', example: 'Can everyone hear me? Thumbs up if yes.' },
            { term: 'Sorry, you broke up there.', meaning: 'Naming a bad line.', example: 'Sorry, you broke up there — could you repeat that?' },
            { term: 'You’re on mute.', meaning: 'The most-used phrase in calls.', example: 'Arjun — you’re on mute.' },
            { term: 'Let me hand over to …', meaning: 'Passing the turn cleanly.', example: 'Let me hand over to Meera for the design update.' },
            { term: 'Just to check we’re all on the same page…', meaning: 'Confirming shared understanding.', example: 'Just to check we’re all on the same page — launch is Friday?' },
            { term: 'I’ll follow up by email.', meaning: 'Closing a call with a record.', example: 'I’ll follow up by email so it’s all in writing.' }
          ],
          dialogue: { title: 'A wobbly conference call', scene: 'David runs a call with a bad line and a muted speaker.',
            lines: [
              { who: 'David', text: 'Can everyone hear me? Thumbs up if yes.' },
              { who: 'Sara', text: 'Loud and clear.' },
              { who: 'David', text: 'Great. Arjun, the update? Arjun — you’re on mute.' },
              { who: 'Arjun', text: 'Sorry — the update is ready.' },
              { who: 'Sara', text: 'Sorry, you broke up there — could you repeat the date?' },
              { who: 'Arjun', text: 'Friday. Just to check we’re all on the same page — launch is Friday? I’ll follow up by email.' }
            ] },
          practice: { task: 'Speak for 60 seconds: run a fake call opening — check the line, hand over to a colleague, and close with a follow-up.', tips: ['Check the line before you start.', 'Say names when you hand over — “over to you, Meera”.', 'Close with “I’ll follow up by email” so nothing is lost.'] },
          takeaway: 'On a call, your voice is your face — check the line, name names, and follow up in writing.'
        }
      ]
    },
    {
      id: 'c1-advanced', title: 'Module 3 — Advanced Speaking', subtitle: 'Argument, persuasion & debate',
      lessons: [
        {
          id: 'c1-arguing-a-case', title: 'Arguing a Case',
          intro: 'A strong argument shows both sides — then explains why yours still wins.',
          items: [
            { term: 'My argument is that…', meaning: 'Stating your claim clearly.', example: 'My argument is that we should invest in training, not tools.' },
            { term: 'The evidence for this is…', meaning: 'Backing your claim.', example: 'The evidence for this is our attrition rate — it doubled.' },
            { term: 'On the other hand, …', meaning: 'Showing the other side fairly.', example: 'On the other hand, training takes time we don’t have.' },
            { term: 'That said, …', meaning: 'Adding a counterpoint briefly.', example: 'That said, the new tool does save an hour a day.' },
            { term: 'It follows that…', meaning: 'Drawing the logical conclusion.', example: 'It follows that we should start with a pilot.' },
            { term: 'In light of this, …', meaning: 'Concluding from the evidence.', example: 'In light of this, I’d suggest we delay by a week.' }
          ],
          dialogue: { title: 'Arguing for training', scene: 'Lena argues for a training budget in the planning meeting.',
            lines: [
              { who: 'Lena', text: 'My argument is that we should invest in training, not tools.' },
              { who: 'Tom', text: 'The evidence for this is our attrition rate — it doubled this year.' },
              { who: 'Lena', text: 'On the other hand, training takes time we don’t have.' },
              { who: 'Tom', text: 'That said, the new tool does save an hour a day.' },
              { who: 'Lena', text: 'True. But it follows that people leave when they don’t grow.' },
              { who: 'Tom', text: 'In light of this, I’d suggest a small pilot — training for one team.' }
            ] },
          practice: { task: 'Speak for 60 seconds: argue that your company should allow two work-from-home days a week.', tips: ['State your claim in the first sentence.', 'Give one piece of evidence, then the other side.', 'Close with “in light of this” and your proposal.'] },
          takeaway: 'A strong argument shows both sides — then explains why yours still wins.'
        },
        {
          id: 'c1-hedging-speculating', title: 'Hedging & Speculating',
          intro: 'At C1, you rarely state facts — you weigh chances, and say so.',
          items: [
            { term: 'It could be argued that…', meaning: 'Presenting a view carefully.', example: 'It could be argued that remote work hurts new joiners.' },
            { term: 'In all likelihood, …', meaning: 'Saying what will probably happen.', example: 'In all likelihood, the launch will slip by a week.' },
            { term: 'It’s hard to say for sure, but…', meaning: 'Speculating honestly.', example: 'It’s hard to say for sure, but I expect growth to slow.' },
            { term: 'Chances are, …', meaning: 'Saying something is likely.', example: 'Chances are, the client will ask for a discount.' },
            { term: 'To some extent, …', meaning: 'Limiting your claim.', example: 'To some extent, the delay was our fault.' },
            { term: 'There’s every chance that…', meaning: 'Saying something is very likely.', example: 'There’s every chance that the market will recover by June.' }
          ],
          dialogue: { title: 'Speculating about next quarter', scene: 'David and Sara guess how the quarter will end.',
            lines: [
              { who: 'David', text: 'Will we hit the target?' },
              { who: 'Sara', text: 'It’s hard to say for sure, but I expect us to get close.' },
              { who: 'David', text: 'In all likelihood, the launch will slip by a week.' },
              { who: 'Sara', text: 'Chances are, the client will ask for a discount first.' },
              { who: 'David', text: 'To some extent, the delay was our fault.' },
              { who: 'Sara', text: 'True — but there’s every chance the market will recover by June.' }
            ] },
          practice: { task: 'Speak for 60 seconds: speculate about your industry in five years — use three hedges.', tips: ['Use “in all likelihood” for your main prediction.', 'Soften every claim with “to some extent” or “chances are”.', 'Never state a guess as a fact.'] },
          takeaway: 'At C1, you rarely state facts — you weigh chances, and say so.'
        },
        {
          id: 'c1-persuading', title: 'Persuading & Influencing',
          intro: 'Persuasion is not pressure — it is showing the other person their own benefit.',
          items: [
            { term: 'Imagine if…', meaning: 'Painting a picture of the result.', example: 'Imagine if onboarding took one day instead of five.' },
            { term: 'The benefit for you is…', meaning: 'Saying what’s in it for them.', example: 'The benefit for you is half the support tickets.' },
            { term: 'What’s in it for you is…', meaning: 'Focusing on their gain.', example: 'What’s in it for you is a quieter inbox.' },
            { term: 'Wouldn’t it be better to…?', meaning: 'A gentle persuasive question.', example: 'Wouldn’t it be better to test with real users first?' },
            { term: 'The way I see it, everyone wins if…', meaning: 'Framing it as shared gain.', example: 'The way I see it, everyone wins if we pilot first.' },
            { term: 'Just think about it: …', meaning: 'Inviting them to consider.', example: 'Just think about it: two hours saved every single day.' }
          ],
          dialogue: { title: 'Persuading the team to pilot', scene: 'Ravi persuades Priya to try a one-day setup.',
            lines: [
              { who: 'Ravi', text: 'Imagine if onboarding took one day instead of five.' },
              { who: 'Priya', text: 'The benefit for you is half the support tickets, right?' },
              { who: 'Ravi', text: 'Exactly. What’s in it for you is a quieter inbox.' },
              { who: 'Priya', text: 'Wouldn’t it be better to test with real users first?' },
              { who: 'Ravi', text: 'The way I see it, everyone wins if we pilot with one team.' },
              { who: 'Priya', text: 'Just think about it: two hours saved every single day. Let’s pilot it.' }
            ] },
          practice: { task: 'Speak for 60 seconds: persuade a friend to join your morning gym class.', tips: ['Start with “imagine if…”.', 'Say what’s in it for them, not for you.', 'End with a small, easy first step.'] },
          takeaway: 'Persuasion is not pressure — it is showing the other person their own benefit.'
        },
        {
          id: 'c1-negotiating', title: 'Negotiating Out Loud',
          intro: 'How to negotiate a deal both sides can accept.',
          items: [
            { term: 'If you can do X, we can do Y.', meaning: 'A conditional offer.', example: 'If you can sign this week, we can offer a ten percent discount.' },
            { term: 'We can meet you halfway.', meaning: 'Offering a compromise.', example: 'We can meet you halfway on the price.' },
            { term: 'What’s your bottom line?', meaning: 'The lowest price you will accept.', example: 'What’s your bottom line on the annual fee?' },
            { term: 'That’s a deal-breaker for us.', meaning: 'A condition you cannot accept.', example: 'No support on weekends is a deal-breaker for us.' },
            { term: 'Let’s look at the bigger picture.', meaning: 'Considering the whole deal.', example: 'Let’s look at the bigger picture — a three-year deal helps us both.' },
            { term: 'We need some time to think it over.', meaning: 'Asking for time to decide.', example: 'We need some time to think it over — we’ll reply tomorrow.' }
          ],
          dialogue: { title: 'Closing a deal', scene: 'Anita negotiates the price with a client.',
            lines: [
              { who: 'Client', text: 'Your price is higher than the other vendor.' },
              { who: 'Anita', text: 'What’s your bottom line on the budget?' },
              { who: 'Client', text: 'We can pay eighty thousand, not ninety.' },
              { who: 'Anita', text: 'If you can sign this week, we can do eighty-five.' },
              { who: 'Client', text: 'Eighty-two, and we need weekend support.' },
              { who: 'Anita', text: 'We can meet you halfway — eighty-three, with weekend support. Deal?' }
            ] },
          practice: { task: 'Speak for 60 seconds: negotiate a later deadline with your manager — offer something in return.', tips: ['Open with a conditional: “if you can…, we can…”.', 'Name your bottom line only when you must.', 'End with a clear yes or a time to decide.'] },
          takeaway: 'Negotiate on interests, not positions — and never accept the first offer.'
        },
        {
          id: 'c1-debating', title: 'Debating',
          intro: 'A good debater steelmans the other side — then shows why their case still wins.',
          items: [
            { term: 'I’d like to challenge that point.', meaning: 'Disagreeing in a debate.', example: 'I’d like to challenge that point — the data says otherwise.' },
            { term: 'Let me play devil’s advocate.', meaning: 'Arguing the other side to test it.', example: 'Let me play devil’s advocate: what if users hate it?' },
            { term: 'To rebut that, …', meaning: 'Answering an argument directly.', example: 'To rebut that, the pilot showed the opposite.' },
            { term: 'I concede that point, but…', meaning: 'Giving ground, then pushing back.', example: 'I concede that point, but the cost is still too high.' },
            { term: 'The crux of the matter is…', meaning: 'The heart of the issue.', example: 'The crux of the matter is trust — do users trust us?' },
            { term: 'In conclusion, …', meaning: 'Closing your case.', example: 'In conclusion, the evidence favours waiting.' }
          ],
          dialogue: { title: 'A debate about working from home', scene: 'Tom and Lena debate the office policy.',
            lines: [
              { who: 'Tom', text: 'I’d like to challenge that point — the data says remote workers are happier.' },
              { who: 'Lena', text: 'Let me play devil’s advocate: what if new joiners never learn the culture?' },
              { who: 'Tom', text: 'To rebut that, our last three joiners were all remote — and they’re thriving.' },
              { who: 'Lena', text: 'I concede that point, but the cost of empty desks is real.' },
              { who: 'Tom', text: 'The crux of the matter is trust — do we trust people to work?' },
              { who: 'Lena', text: 'In conclusion, the evidence favours a hybrid week.' }
            ] },
          practice: { task: 'Speak for 60 seconds: debate “Social media does more harm than good” — argue one side, then rebut yourself.', tips: ['Open with “I’d like to challenge that point”.', 'Concede one point, then push back.', 'Close with “in conclusion” and your verdict.'] },
          takeaway: 'A good debater steelmans the other side — then shows why their case still wins.'
        },
        {
          id: 'c1-making-concessions', title: 'Making Concessions',
          intro: 'Conceding a point shows strength, not weakness — it buys you trust for the point that matters.',
          items: [
            { term: 'I take your point, but …', meaning: 'Accepting, then pushing back.', example: 'I take your point, but the timing still worries me.' },
            { term: 'Granted, …', meaning: 'Admitting something is true.', example: 'Granted, the design is better — but it costs twice as much.' },
            { term: 'Fair enough, however …', meaning: 'Giving ground gracefully.', example: 'Fair enough, however the risk is still ours.' },
            { term: 'I’ll concede that …', meaning: 'A formal concession.', example: 'I’ll concede that the pilot worked — in one city.' },
            { term: 'You’re right about that.', meaning: 'A clean, warm concession.', example: 'You’re right about that — the old tool was slow.' },
            { term: 'That much is true, and yet …', meaning: 'Conceding, then turning.', example: 'That much is true, and yet the market has moved on.' }
          ],
          dialogue: { title: 'Conceding to win the bigger point', scene: 'Lena concedes small points to win the pricing argument.',
            lines: [
              { who: 'Tom', text: 'Your price is too high.' },
              { who: 'Lena', text: 'Granted, we’re not the cheapest — but we’re the fastest.' },
              { who: 'Tom', text: 'Speed isn’t everything.' },
              { who: 'Lena', text: 'You’re right about that. Fair enough, however the delay costs you more than the fee.' },
              { who: 'Tom', text: 'That much is true, and yet I need a lower number.' },
              { who: 'Lena', text: 'I’ll concede that — let’s meet in the middle.' }
            ] },
          practice: { task: 'Speak for 60 seconds: argue for working from home — concede two points first, then win your case.', tips: ['Concede early — it makes you sound fair.', 'Use “granted” for small points, not your main one.', 'After a concession, say “and yet” and return to your case.'] },
          takeaway: 'Concede the small points — it buys you the credibility to win the big one.'
        },
        {
          id: 'c1-rebutting-arguments', title: 'Rebutting an Argument',
          intro: 'A rebuttal takes the other side’s best point apart — calmly, with evidence, not volume.',
          items: [
            { term: 'That doesn’t quite hold up, because …', meaning: 'Challenging gently.', example: 'That doesn’t quite hold up, because the pilot says otherwise.' },
            { term: 'The flaw in that argument is …', meaning: 'Naming the weak spot.', example: 'The flaw in that argument is the sample — ten users.' },
            { term: 'With respect, the evidence suggests otherwise.', meaning: 'A firm, polite rebuttal.', example: 'With respect, the evidence suggests otherwise.' },
            { term: 'That’s true, but it doesn’t follow that …', meaning: 'Breaking the logic.', example: 'That’s true, but it doesn’t follow that we should wait.' },
            { term: 'Let’s look at the facts.', meaning: 'Returning to evidence.', example: 'Let’s look at the facts — sales rose in both test cities.' },
            { term: 'If that were true, then …', meaning: 'Testing the claim.', example: 'If that were true, then the old tool would have worked.' }
          ],
          dialogue: { title: 'Rebutting the “too expensive” claim', scene: 'Arjun rebuts Rahul’s claim about the new tool.',
            lines: [
              { who: 'Rahul', text: 'The new tool is too expensive.' },
              { who: 'Arjun', text: 'That doesn’t quite hold up, because it replaces three tools.' },
              { who: 'Rahul', text: 'Still — the licence alone is huge.' },
              { who: 'Arjun', text: 'Let’s look at the facts — last year we paid more for the three together.' },
              { who: 'Rahul', text: 'But the training cost…' },
              { who: 'Arjun', text: 'With respect, the evidence suggests otherwise — the pilot team needed half a day.' }
            ] },
          practice: { task: 'Speak for 60 seconds: rebut “We should never work from home” — challenge the logic, then bring the facts.', tips: ['Attack the argument, never the person.', 'Use “let’s look at the facts” before your evidence.', 'Test the claim: “if that were true, then…”'] },
          takeaway: 'A rebuttal is surgery, not a shouting match — find the weak link, then cut it with facts.'
        },
        {
          id: 'c1-using-humour', title: 'Using Humour in Speech',
          intro: 'A little humour opens a room — keep it light, kind, and on your side, never theirs.',
          items: [
            { term: 'Don’t quote me on this, but …', meaning: 'A playful opener.', example: 'Don’t quote me on this, but I actually liked the old logo.' },
            { term: 'I wish I could say …', meaning: 'Self-deprecating humour.', example: 'I wish I could say I planned it — I got lucky.' },
            { term: 'That’s one way to put it.', meaning: 'A dry, amused reply.', example: '“A challenge”? That’s one way to put it.' },
            { term: 'The good news is …', meaning: 'Humour that reframes.', example: 'The good news is we found the bug before the client did.' },
            { term: 'I’ll take that as a compliment.', meaning: 'Turning a tease around.', example: '“You’re obsessed with the detail.” I’ll take that as a compliment.' },
            { term: 'Famous last words, but …', meaning: 'Joking about your own confidence.', example: 'Famous last words, but this time the launch will be smooth.' }
          ],
          dialogue: { title: 'Lightening a tense meeting', scene: 'Meera uses humour to ease a tense budget review.',
            lines: [
              { who: 'Meera', text: 'Don’t quote me on this, but I actually liked the old logo.' },
              { who: 'Rahul', text: 'You would — it was your design.' },
              { who: 'Meera', text: 'I wish I could say I planned the saving — I got lucky.' },
              { who: 'Rahul', text: '“Lucky”? That’s one way to put it.' },
              { who: 'Meera', text: 'The good news is we found the overspend before the client did.' },
              { who: 'Rahul', text: 'Famous last words, but this time the budget will hold.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a team update with one light, kind joke — then get serious.', tips: ['Joke about yourself, never about a colleague.', 'Keep it to one line — then move on.', 'If it doesn’t land, smile and carry on — never explain the joke.'] },
          takeaway: 'Humour is a door-opener — light, kind, and brief, or not at all.'
        },
        {
          id: 'c1-emphasising-point', title: 'Emphasising a Point',
          intro: 'If everything is important, nothing is — mark the one point that must survive the meeting.',
          items: [
            { term: 'What really matters here is …', meaning: 'Marking the priority.', example: 'What really matters here is the user, not the feature list.' },
            { term: 'The crucial thing is …', meaning: 'Naming the decisive point.', example: 'The crucial thing is the launch date — it can’t move.' },
            { term: 'Above all, …', meaning: 'The strongest marker.', example: 'Above all, we must not break trust.' },
            { term: 'I can’t stress this enough: …', meaning: 'Urgent emphasis.', example: 'I can’t stress this enough: test before you ship.' },
            { term: 'At the end of the day, …', meaning: 'Cutting to what counts.', example: 'At the end of the day, the client pays for results.' },
            { term: 'The bottom line is …', meaning: 'The summary that lands.', example: 'The bottom line is we need two more weeks.' }
          ],
          dialogue: { title: 'Marking the one thing that matters', scene: 'Priya makes sure the team remembers the deadline.',
            lines: [
              { who: 'Priya', text: 'What really matters here is the deadline — Friday, no exceptions.' },
              { who: 'Arjun', text: 'What about the design polish?' },
              { who: 'Priya', text: 'Above all, we must ship on time. I can’t stress this enough: the client has a launch event.' },
              { who: 'Arjun', text: 'So polish can wait?' },
              { who: 'Priya', text: 'At the end of the day, the client pays for results, not polish.' },
              { who: 'Arjun', text: 'The bottom line is — ship Friday, polish next week.' }
            ] },
          practice: { task: 'Speak for 60 seconds: argue for one change — mark it with “what really matters here is” and close with “the bottom line is”.', tips: ['Pick one point to emphasise — not three.', 'Stress the key words: “the crucial thing is”.', 'Close with “the bottom line is” and stop talking.'] },
          takeaway: 'Emphasis is a highlighter — use it on one point, or it highlights nothing.'
        },
        {
          id: 'c1-strong-disagreement', title: 'Dealing with Strong Disagreement',
          intro: 'When tempers rise, lower your voice and raise your structure — stay calm, stay specific, stay kind.',
          items: [
            { term: 'I hear what you’re saying, and yet …', meaning: 'Holding firm, kindly.', example: 'I hear what you’re saying, and yet the data says otherwise.' },
            { term: 'I’m afraid I have to disagree.', meaning: 'A clear, calm no.', example: 'I’m afraid I have to disagree — the risk is too high.' },
            { term: 'Let’s agree to differ on this one.', meaning: 'Parking a clash.', example: 'Let’s agree to differ on this one and move on.' },
            { term: 'We’re going round in circles.', meaning: 'Naming a stuck debate.', example: 'We’re going round in circles — let’s check the facts.' },
            { term: 'Can we take a step back?', meaning: 'Cooling the room.', example: 'Can we take a step back and look at the goal?' },
            { term: 'I’m not comfortable with that.', meaning: 'A firm boundary.', example: 'I’m not comfortable with that — it breaks our promise to users.' }
          ],
          dialogue: { title: 'Cooling a heated argument', scene: 'David and Sara clash over the budget — then cool it down.',
            lines: [
              { who: 'David', text: 'We have to cut the design team.' },
              { who: 'Sara', text: 'I’m afraid I have to disagree — the design is what sells.' },
              { who: 'David', text: 'The numbers say otherwise!' },
              { who: 'Sara', text: 'Can we take a step back and look at the goal?' },
              { who: 'David', text: 'We’re going round in circles.' },
              { who: 'Sara', text: 'Let’s agree to differ on this one — and ask finance for the real numbers.' }
            ] },
          practice: { task: 'Speak for 60 seconds: disagree strongly with “We should fire the whole team” — stay calm, specific, and kind.', tips: ['Lower your voice when the room gets loud.', 'Say “I hear what you’re saying, and yet…” — never “you’re wrong”.', 'If it loops, say “we’re going round in circles” and suggest facts.'] },
          takeaway: 'In a clash, the calmest voice wins — lower your volume, raise your structure.'
        }
      ]
    },
    {
      id: 'c1-mastery', title: 'Module 4 — Mastery Speaking', subtitle: 'Stories, spontaneity & leadership',
      lessons: [
        {
          id: 'c1-storytelling', title: 'Storytelling',
          intro: 'A story is not what happened — it is what it meant.',
          items: [
            { term: 'It all started when…', meaning: 'Opening a story.', example: 'It all started when the server crashed on launch day.' },
            { term: 'And then, out of nowhere, …', meaning: 'Adding a surprise turn.', example: 'And then, out of nowhere, the client called to say yes.' },
            { term: 'To cut a long story short, …', meaning: 'Skipping to the end.', example: 'To cut a long story short, we shipped on time.' },
            { term: 'The moral of the story is…', meaning: 'The lesson of the story.', example: 'The moral of the story is: always have a backup.' },
            { term: 'You should have seen their faces!', meaning: 'Showing the reaction.', example: 'You should have seen their faces when the demo worked!' },
            { term: 'Looking back, …', meaning: 'Reflecting on the story.', example: 'Looking back, the failure taught us more than the win.' }
          ],
          dialogue: { title: 'The launch-day story', scene: 'Ravi tells the team how the first launch went.',
            lines: [
              { who: 'Ravi', text: 'It all started when the server crashed on launch day.' },
              { who: 'Meera', text: 'And then, out of nowhere, the client called to say yes?' },
              { who: 'Ravi', text: 'Almost. First we fixed it in two hours — you should have seen their faces when the demo worked!' },
              { who: 'Meera', text: 'To cut a long story short, we shipped on time.' },
              { who: 'Ravi', text: 'We did. The moral of the story is: always have a backup.' },
              { who: 'Meera', text: 'Looking back, the failure taught us more than the win.' }
            ] },
          practice: { task: 'Speak for 60 seconds: tell the story of your biggest work mistake — and what it taught you.', tips: ['Open with “it all started when…”.', 'Add one surprise turn with “out of nowhere”.', 'End with “the moral of the story is…”.'] },
          takeaway: 'A story is not what happened — it is what it meant.'
        },
        {
          id: 'c1-impromptu-speaking', title: 'Impromptu Speaking',
          intro: 'Impromptu speaking is a skill, not a talent — buy time, start simple, land the point.',
          items: [
            { term: 'Off the top of my head, …', meaning: 'Saying what you think right now.', example: 'Off the top of my head, I’d say the launch will slip.' },
            { term: 'Let me think about that for a second.', meaning: 'Buying thinking time, politely.', example: 'Let me think about that for a second — the numbers matter here.' },
            { term: 'The first thing that comes to mind is…', meaning: 'Starting with your first idea.', example: 'The first thing that comes to mind is the cost.' },
            { term: 'Where was I? Oh yes, …', meaning: 'Getting back on track.', example: 'Where was I? Oh yes — the timeline.' },
            { term: 'In a nutshell, …', meaning: 'Summing up quickly.', example: 'In a nutshell, we need more time and fewer features.' },
            { term: 'That’s all I’ve got for now.', meaning: 'Closing honestly when you’re done.', example: 'That’s all I’ve got for now — happy to discuss.' }
          ],
          dialogue: { title: 'Put on the spot', scene: 'The manager asks Tom for an update with no warning.',
            lines: [
              { who: 'Manager', text: 'Tom, quick update on the project — no slides, just tell us.' },
              { who: 'Tom', text: 'Let me think about that for a second. Off the top of my head, we’re on track.' },
              { who: 'Manager', text: 'And the risks?' },
              { who: 'Tom', text: 'The first thing that comes to mind is the vendor — they’re a week late.' },
              { who: 'Manager', text: 'What do we do?' },
              { who: 'Tom', text: 'In a nutshell, we need a backup. That’s all I’ve got for now — happy to discuss.' }
            ] },
          practice: { task: 'Speak for 60 seconds with no preparation: “The best job I ever had.”', tips: ['Buy time with “let me think about that for a second”.', 'Start with the first thing that comes to mind.', 'If you lose the thread, say “where was I?” and carry on.'] },
          takeaway: 'Impromptu speaking is a skill, not a talent — buy time, start simple, land the point.'
        },
        {
          id: 'c1-cross-cultural-speaking', title: 'Cross-Cultural Speaking',
          intro: 'When cultures differ, ask before you act — curiosity is the best etiquette.',
          items: [
            { term: 'How do you usually handle this?', meaning: 'Asking about their norms.', example: 'How do you usually handle deadlines in your team?' },
            { term: 'Please correct me if I’m wrong.', meaning: 'Inviting correction politely.', example: 'Please correct me if I’m wrong — in Japan, the senior speaks first?' },
            { term: 'In our culture, we…', meaning: 'Explaining your own norms.', example: 'In our culture, we say no indirectly — “let me think about it” often means no.' },
            { term: 'Let’s be mindful of time zones.', meaning: 'Respecting other people’s hours.', example: 'Let’s be mindful of time zones — 9 am here is 5:30 am there.' },
            { term: 'Could you explain what that means?', meaning: 'Asking about an unfamiliar custom.', example: 'Could you explain what that gesture means?' },
            { term: 'Respect looks different everywhere.', meaning: 'A reminder to stay curious.', example: 'Respect looks different everywhere — ask, don’t assume.' }
          ],
          dialogue: { title: 'Preparing for a Tokyo client', scene: 'Lena and Tom prepare for a first meeting.',
            lines: [
              { who: 'Lena', text: 'Our new client is in Tokyo. How do you usually handle first meetings?' },
              { who: 'Tom', text: 'Please correct me if I’m wrong — the senior speaks first, and we exchange cards with both hands.' },
              { who: 'Lena', text: 'That’s right. And in our culture, we say “let me think about it” when we mean no — let’s be direct with them instead.' },
              { who: 'Tom', text: 'Good point. Let’s be mindful of time zones too — no 7 am calls for them.' },
              { who: 'Lena', text: 'Agreed. Could you explain what that bow means, so I don’t get it wrong?' },
              { who: 'Tom', text: 'Happy to. Respect looks different everywhere — let’s ask, not assume.' }
            ] },
          practice: { task: 'Speak for 60 seconds: explain one custom from your culture to someone from another country.', tips: ['Start with “in our culture, we…”.', 'Invite correction: “please correct me if I’m wrong”.', 'Ask how they handle the same thing.'] },
          takeaway: 'When cultures differ, ask before you act — curiosity is the best etiquette.'
        },
        {
          id: 'c1-difficult-conversations', title: 'Difficult Conversations',
          intro: 'Hard conversations work when you open with care, stick to facts, and end with a plan.',
          items: [
            { term: 'I wanted to talk about something important.', meaning: 'Opening a serious talk.', example: 'I wanted to talk about something important — the missed deadlines.' },
            { term: 'I understand how you feel.', meaning: 'Showing empathy first.', example: 'I understand how you feel — the workload has been heavy.' },
            { term: 'Let’s focus on the facts.', meaning: 'Keeping the talk objective.', example: 'Let’s focus on the facts: three deadlines slipped.' },
            { term: 'What would help you?', meaning: 'Asking what support they need.', example: 'What would help you meet the next deadline?' },
            { term: 'Let’s agree on a plan.', meaning: 'Moving to solutions.', example: 'Let’s agree on a plan — daily check-ins for two weeks.' },
            { term: 'I appreciate your honesty.', meaning: 'Thanking them for being open.', example: 'I appreciate your honesty — let’s fix this together.' }
          ],
          dialogue: { title: 'Missed deadlines', scene: 'Anita talks to Vikram about two slipped deadlines.',
            lines: [
              { who: 'Anita', text: 'Vikram, I wanted to talk about something important — the last two deadlines.' },
              { who: 'Vikram', text: 'I know. The on-call week left me no time.' },
              { who: 'Anita', text: 'I understand how you feel. Let’s focus on the facts — what blocked you?' },
              { who: 'Vikram', text: 'Two urgent bugs. I didn’t flag them early enough.' },
              { who: 'Anita', text: 'What would help you next time? Let’s agree on a plan.' },
              { who: 'Vikram', text: 'A daily check-in would help — and I’ll flag blockers the same day.' },
              { who: 'Anita', text: 'Good. I appreciate your honesty — let’s fix this together.' }
            ] },
          practice: { task: 'Speak for 60 seconds: tell a colleague their work needs redoing — kindly, with facts, ending in a plan.', tips: ['Open with care, not the problem.', 'Stick to facts: what, when, impact.', 'End with a plan you both agree on.'] },
          takeaway: 'Hard conversations work when you open with care, stick to facts, and end with a plan.'
        },
        {
          id: 'c1-leadership-speaking', title: 'Leadership Speaking',
          intro: 'Leaders don’t just inform — they give direction, meaning, and thanks.',
          items: [
            { term: 'Here’s where we’re headed.', meaning: 'Painting the direction.', example: 'Here’s where we’re headed: the best support team in the industry.' },
            { term: 'I’m asking you to trust me on this.', meaning: 'Asking for trust directly.', example: 'I’m asking you to trust me on this — the pivot will pay off.' },
            { term: 'This matters because…', meaning: 'Giving the why.', example: 'This matters because our users depend on us.' },
            { term: 'I know this is hard, and…', meaning: 'Acknowledging difficulty, then leading.', example: 'I know this is hard, and I’m proud of how the team has responded.' },
            { term: 'Let’s own this together.', meaning: 'Sharing responsibility.', example: 'Let’s own this together — the win and the risk.' },
            { term: 'Thank you — you made this happen.', meaning: 'Crediting the team.', example: 'Thank you — you made this happen, not me.' }
          ],
          dialogue: { title: 'Rallying the team', scene: 'Anita addresses the team before a hard quarter.',
            lines: [
              { who: 'Anita', text: 'Here’s where we’re headed: the best support team in the industry.' },
              { who: 'Vikram', text: 'That’s a big goal. How do we get there?' },
              { who: 'Anita', text: 'This matters because our users depend on us — every single day.' },
              { who: 'Vikram', text: 'The hours will be long, though.' },
              { who: 'Anita', text: 'I know this is hard, and I’m proud of how the team has responded.' },
              { who: 'Anita', text: 'Let’s own this together. Thank you — you made this happen.' }
            ] },
          practice: { task: 'Speak for 60 seconds: rally your team before a hard week — direction, why, and thanks.', tips: ['Say where you’re headed in one sentence.', 'Give the why: “this matters because…”.', 'End by crediting the team, not yourself.'] },
          takeaway: 'Leaders don’t just inform — they give direction, meaning, and thanks.'
        },
        {
          id: 'c1-mentoring-conversations', title: 'Mentoring Conversations',
          intro: 'A mentor doesn’t give answers — they ask the question that lets the other person find one.',
          items: [
            { term: 'What would you do differently next time?', meaning: 'A coaching question.', example: 'What would you do differently next time?' },
            { term: 'Let’s think through your options.', meaning: 'Opening the choice.', example: 'Let’s think through your options — there are three.' },
            { term: 'What’s holding you back?', meaning: 'Finding the real blocker.', example: 'What’s holding you back — the skill, or the confidence?' },
            { term: 'You’ve got this — and here’s why.', meaning: 'Encouragement with evidence.', example: 'You’ve got this — and here’s why: you did it last quarter.' },
            { term: 'What does success look like here?', meaning: 'Setting the target together.', example: 'What does success look like here — for you, not for me?' },
            { term: 'I’m here if you get stuck.', meaning: 'Offering support without taking over.', example: 'I’m here if you get stuck — but try it first.' }
          ],
          dialogue: { title: 'A mentoring chat', scene: 'Anita mentors Vikram after a tough first presentation.',
            lines: [
              { who: 'Anita', text: 'How did it feel?' },
              { who: 'Vikram', text: 'Terrible. I froze on the second slide.' },
              { who: 'Anita', text: 'What would you do differently next time?' },
              { who: 'Vikram', text: 'Practise the opening until it’s automatic.' },
              { who: 'Anita', text: 'You’ve got this — and here’s why: your content was strong.' },
              { who: 'Vikram', text: 'What does success look like here — for the next one?' },
              { who: 'Anita', text: 'You, calm, telling the story. I’m here if you get stuck — but try it first.' }
            ] },
          practice: { task: 'Speak for 60 seconds: mentor a colleague who failed a task — ask two questions before you give any advice.', tips: ['Ask “what would you do differently?” first.', 'Encourage with evidence: “you’ve got this — and here’s why”.', 'End with “I’m here if you get stuck”.'] },
          takeaway: 'A mentor asks the question that lets the other person find the answer.'
        },
        {
          id: 'c1-public-speaking', title: 'Public Speaking',
          intro: 'A stage is just a bigger room — open with a hook, slow down, pause, and close on the one line they’ll remember.',
          items: [
            { term: 'Thank you for having me.', meaning: 'The warm opener.', example: 'Thank you for having me — it’s good to be here.' },
            { term: 'Let me start with a story.', meaning: 'The hook that wins attention.', example: 'Let me start with a story — about a user called Meera.' },
            { term: 'Here’s the thing.', meaning: 'A pause-and-punch phrase.', example: 'Here’s the thing: our users don’t want more features.' },
            { term: 'Let that sink in.', meaning: 'Pausing after a big point.', example: 'We doubled in a year. Let that sink in.' },
            { term: 'So, what does this mean for you?', meaning: 'Turning to the audience.', example: 'So, what does this mean for you? Faster work, less waiting.' },
            { term: 'I’ll leave you with this.', meaning: 'The memorable close.', example: 'I’ll leave you with this: build for one user, not for everyone.' }
          ],
          dialogue: { title: 'Opening a talk', scene: 'Sara opens her conference talk.',
            lines: [
              { who: 'Host', text: 'Please welcome Sara.' },
              { who: 'Sara', text: 'Thank you for having me — it’s good to be here.' },
              { who: 'Sara', text: 'Let me start with a story — about a user called Meera.' },
              { who: 'Sara', text: 'Here’s the thing: Meera didn’t want more features. She wanted less waiting.' },
              { who: 'Sara', text: 'We doubled in a year. Let that sink in.' },
              { who: 'Sara', text: 'So, what does this mean for you? Faster work. I’ll leave you with this: build for one user, not for everyone.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a talk with a story, pause after your big number, and close with “I’ll leave you with this”.', tips: ['Open with “let me start with a story”.', 'Pause after a big number — “let that sink in”.', 'Close on one line, then stop.'] },
          takeaway: 'A talk is a story with pauses — hook them, slow down, and close on one line.'
        },
        {
          id: 'c1-media-interviews', title: 'Media Interviews',
          intro: 'In an interview, you don’t answer the question — you answer with your message, bridged from their question.',
          items: [
            { term: 'The real question is …', meaning: 'Bridging to your message.', example: 'The real question is whether users are safer now.' },
            { term: 'What matters most is …', meaning: 'Reframing to your point.', example: 'What matters most is what we do next.' },
            { term: 'I can’t speak to that, but I can tell you …', meaning: 'Dodging cleanly.', example: 'I can’t speak to that, but I can tell you our plan.' },
            { term: 'Let me be clear: …', meaning: 'A firm, quotable line.', example: 'Let me be clear: we will fix this.' },
            { term: 'That’s not quite how I’d put it.', meaning: 'Correcting a loaded question.', example: 'That’s not quite how I’d put it — we grew, we didn’t cut corners.' },
            { term: 'The bottom line for our users is …', meaning: 'Closing on the user.', example: 'The bottom line for our users is a faster, safer app.' }
          ],
          dialogue: { title: 'A tricky interview', scene: 'A journalist presses Priya about a delay.',
            lines: [
              { who: 'Journalist', text: 'Your launch was late — was it a failure?' },
              { who: 'Priya', text: 'That’s not quite how I’d put it — we chose quality over speed.' },
              { who: 'Journalist', text: 'But users waited months.' },
              { who: 'Priya', text: 'The real question is whether users are safer now — and they are.' },
              { who: 'Journalist', text: 'What about the cost?' },
              { who: 'Priya', text: 'I can’t speak to that, but I can tell you our plan. Let me be clear: we will fix this — the bottom line for our users is a faster, safer app.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer “Why did the project fail?” — bridge to your message twice, and close on the user.', tips: ['Bridge with “the real question is…”.', 'Never repeat a loaded word back at them.', 'Close with “the bottom line for our users is…”.'] },
          takeaway: 'In an interview, bridge from their question to your message — and close on the user.'
        },
        {
          id: 'c1-crisis-communication', title: 'Crisis Communication',
          intro: 'In a crisis, people need three things: honesty, facts, and the next step — in that order.',
          items: [
            { term: 'I want to be straight with you.', meaning: 'Opening with honesty.', example: 'I want to be straight with you — we made a mistake.' },
            { term: 'Here’s what we know so far.', meaning: 'Facts first, no guessing.', example: 'Here’s what we know so far: the outage started at 9am.' },
            { term: 'Here’s what we don’t know yet.', meaning: 'Admitting the gaps.', example: 'Here’s what we don’t know yet: how many users are affected.' },
            { term: 'Here’s what we’re doing about it.', meaning: 'The action.', example: 'Here’s what we’re doing about it: a fix is going out tonight.' },
            { term: 'We’ll keep you updated.', meaning: 'Promising the next message.', example: 'We’ll keep you updated — the next message comes at 6pm.' },
            { term: 'I’m sorry — and here’s how we’ll make it right.', meaning: 'Apology plus action.', example: 'I’m sorry — and here’s how we’ll make it right: a full refund.' }
          ],
          dialogue: { title: 'Telling users about an outage', scene: 'David tells the team how to talk about the outage.',
            lines: [
              { who: 'David', text: 'I want to be straight with you — the service went down at 9am.' },
              { who: 'Meera', text: 'What do we tell users?' },
              { who: 'David', text: 'Here’s what we know so far: it’s our server, not theirs. Here’s what we don’t know yet: how many are affected.' },
              { who: 'Meera', text: 'And the fix?' },
              { who: 'David', text: 'Here’s what we’re doing about it: a fix goes out tonight. We’ll keep you updated — the next message comes at 6pm.' },
              { who: 'Meera', text: 'And an apology?' },
              { who: 'David', text: 'I’m sorry — and here’s how we’ll make it right: a full refund.' }
            ] },
          practice: { task: 'Speak for 60 seconds: tell your team the launch slipped a week — honesty, facts, action, apology.', tips: ['Open with “I want to be straight with you”.', 'Separate what you know from what you don’t.', 'Always end with the next step and when you’ll update.'] },
          takeaway: 'In a crisis, say what happened, what you know, what you’re doing — and when you’ll update.'
        },
        {
          id: 'c1-inspiring-team', title: 'Inspiring a Team',
          intro: 'Inspiration is a picture of the future, painted in words the team can see themselves in.',
          items: [
            { term: 'Here’s the bigger picture.', meaning: 'Zooming out to the vision.', example: 'Here’s the bigger picture: every school in the country using our app.' },
            { term: 'Imagine where we could be …', meaning: 'Painting the future.', example: 'Imagine where we could be in a year — the best team in the company.' },
            { term: 'Every one of you played a part.', meaning: 'Crediting the team.', example: 'Every one of you played a part in this launch.' },
            { term: 'This is bigger than any one of us.', meaning: 'Making it a shared cause.', example: 'This is bigger than any one of us — it’s about the users.' },
            { term: 'We’ve come so far — and we’re just getting started.', meaning: 'Momentum plus promise.', example: 'We’ve come so far — and we’re just getting started.' },
            { term: 'Let’s make it happen.', meaning: 'The call to action.', example: 'Let’s make it happen — starting today.' }
          ],
          dialogue: { title: 'Rallying the team for the final push', scene: 'Anita rallies the team before launch week.',
            lines: [
              { who: 'Anita', text: 'Here’s the bigger picture: every school in the country using our app.' },
              { who: 'Vikram', text: 'That’s a long way off.' },
              { who: 'Anita', text: 'Imagine where we could be in a year — the best team in the company.' },
              { who: 'Vikram', text: 'What got us here?' },
              { who: 'Anita', text: 'Every one of you played a part. This is bigger than any one of us — it’s about the users.' },
              { who: 'Anita', text: 'We’ve come so far — and we’re just getting started. Let’s make it happen.' }
            ] },
          practice: { task: 'Speak for 60 seconds: inspire your team before a hard week — the bigger picture, their part in it, and the call to action.', tips: ['Paint the future: “imagine where we could be…”.', 'Credit the team: “every one of you played a part”.', 'Close with “let’s make it happen” — then stop.'] },
          takeaway: 'Inspiration is a picture of the future the team can see themselves in.'
        }
      ]
    },
    {
      id: 'c1-us-vocab', title: 'Module 5 — C1 US English Vocabulary', subtitle: 'Everyday American vocabulary',
      lessons: [
        {
          id: 'c1-us-everyday-expressions', title: 'Everyday American Expressions',
          intro: 'Sound natural in the US: the short, friendly expressions Americans use every day.',
          items: [
            { term: 'What’s up?', meaning: 'A casual American greeting — “how are you?”', example: 'Hey, what’s up? Long time no see!' },
            { term: 'No worries.', meaning: '“It’s fine” or “you’re welcome” — a relaxed reply.', example: 'Thanks for covering my shift. — No worries.' },
            { term: 'Sounds good.', meaning: 'Agreeing to a plan in a friendly way.', example: 'Let’s meet at noon. — Sounds good.' },
            { term: 'I’m good.', meaning: '“I’m fine” — also a polite way to say no, thanks.', example: 'Want another coffee? — I’m good, thanks.' },
            { term: 'Hang out', meaning: 'Spend time together, casually.', example: 'We should hang out this weekend.' },
            { term: 'Grab a bite', meaning: 'Get something quick to eat.', example: 'Let’s grab a bite before the movie.' }
          ],
          dialogue: { title: 'Bumping into a friend in Chicago', scene: 'Jake runs into Maya outside a coffee shop in Chicago.',
            lines: [
              { who: 'Jake', text: 'Hey Maya — what’s up? Long time no see!' },
              { who: 'Maya', text: 'Jake! I’m good — just grabbing a coffee before work.' },
              { who: 'Jake', text: 'Want to grab a bite after work? There’s a great taco place nearby.' },
              { who: 'Maya', text: 'Sounds good. What time?' },
              { who: 'Jake', text: 'Around six. We can hang out for an hour — I’ve got an early meeting tomorrow.' },
              { who: 'Maya', text: 'Perfect. See you at six!' },
              { who: 'Jake', text: 'No worries — I’ll text you the address.' }
            ] },
          practice: { task: 'Speak for 60 seconds: greet a friend you haven’t seen in months, using all six expressions.', tips: ['Start with “what’s up?” — not “how do you do?”.', 'Use “sounds good” to accept a plan.', 'End with “no worries” to keep it relaxed.'] },
          takeaway: 'American everyday English is short, warm, and casual — “what’s up?”, “sounds good”, “no worries”.'
        },
        {
          id: 'c1-us-workplace-vocab', title: 'American Workplace Vocabulary',
          intro: 'The words and phrases you’ll hear in every American office, from standup to performance review.',
          items: [
            { term: 'Touch base', meaning: 'Check in briefly with someone.', example: 'Let’s touch base on Friday about the launch.' },
            { term: 'Circle back', meaning: 'Return to a topic later.', example: 'We’ll circle back to the budget next week.' },
            { term: 'Bandwidth', meaning: 'Time and energy available for work.', example: 'I don’t have the bandwidth for another project right now.' },
            { term: 'On my plate', meaning: 'Work I already have to do.', example: 'I’ve got a lot on my plate this quarter.' },
            { term: 'Move the needle', meaning: 'Make a real, measurable difference.', example: 'This feature won’t move the needle on sales.' },
            { term: 'Take this offline', meaning: 'Discuss it separately, not in the meeting.', example: 'Let’s take this offline and sort out the details.' }
          ],
          dialogue: { title: 'A Monday standup in Austin', scene: 'Sara runs the standup with her team at a startup in Austin.',
            lines: [
              { who: 'Sara', text: 'Morning, everyone. Quick standup — who wants to touch base first?' },
              { who: 'Ben', text: 'I’ve got a lot on my plate, so I’ll keep it short — the login fix is done.' },
              { who: 'Sara', text: 'Great. Did it move the needle on sign-ups?' },
              { who: 'Ben', text: 'Not yet. Let’s take this offline — I need ten minutes with the data team.' },
              { who: 'Sara', text: 'Sounds fair. And Priya, do you have the bandwidth to help Ben?' },
              { who: 'Priya', text: 'I do — let’s circle back after lunch and pair on it.' }
            ] },
          practice: { task: 'Speak for 60 seconds: run a fake standup for your team, using all six phrases.', tips: ['Open with “let’s touch base”.', 'Use “on my plate” and “bandwidth” to talk about workload.', 'Close with “let’s circle back” and a time.'] },
          takeaway: 'American office English is full of short verbs — touch base, circle back, move the needle.'
        },
        {
          id: 'c1-us-idioms-conversation', title: 'American Idioms in Conversation',
          intro: 'Idioms Americans use without thinking — learn them, and everyday conversation opens up.',
          items: [
            { term: 'Break the ice', meaning: 'Get people talking and relaxed.', example: 'A joke is a great way to break the ice.' },
            { term: 'Hit the nail on the head', meaning: 'Say exactly the right thing.', example: 'You hit the nail on the head — that’s the real problem.' },
            { term: 'The ball’s in your court', meaning: 'It’s your turn to act now.', example: 'I’ve sent the offer — the ball’s in your court.' },
            { term: 'Cut to the chase', meaning: 'Get straight to the point.', example: 'Let’s cut to the chase — do we have the budget or not?' },
            { term: 'Under the weather', meaning: 'Feeling slightly sick.', example: 'I’m a bit under the weather today, so I’ll work from home.' },
            { term: 'A blessing in disguise', meaning: 'Something bad that turns out to be good.', example: 'Losing that job was a blessing in disguise — I found a better one.' }
          ],
          dialogue: { title: 'Catching up over coffee in New York', scene: 'Dan and Emily catch up at a café in New York.',
            lines: [
              { who: 'Dan', text: 'You look tired — are you under the weather?' },
              { who: 'Emily', text: 'A little. But the new job? A blessing in disguise — I love it.' },
              { who: 'Dan', text: 'You hit the nail on the head — you needed a change.' },
              { who: 'Emily', text: 'Let’s cut to the chase, though — are you coming to the reunion?' },
              { who: 'Dan', text: 'I’d love to. The ball’s in your court — send me the details.' },
              { who: 'Emily', text: 'Done. And next time, let’s break the ice with something other than work talk.' }
            ] },
          practice: { task: 'Speak for 60 seconds: tell a friend about a change in your life, using three of these idioms.', tips: ['Pick idioms that fit your story — don’t force all six.', '“Hit the nail on the head” works when you agree with someone.', 'Use “cut to the chase” only when you want to be direct.'] },
          takeaway: 'Idioms are shortcuts — one phrase carries a whole idea, and Americans use them constantly.'
        },
        {
          id: 'c1-us-phrasal-verbs', title: 'US Phrasal Verbs',
          intro: 'Phrasal verbs are the engine of American English — six of the most useful ones.',
          items: [
            { term: 'Figure out', meaning: 'Understand or solve something.', example: 'We need to figure out why the app keeps crashing.' },
            { term: 'Look into', meaning: 'Investigate something.', example: 'I’ll look into the billing error today.' },
            { term: 'Run into', meaning: 'Meet someone by chance.', example: 'I ran into my old teacher at the grocery store.' },
            { term: 'Come up with', meaning: 'Think of an idea or a plan.', example: 'Can you come up with a better name for the feature?' },
            { term: 'Put off', meaning: 'Delay something to later.', example: 'Don’t put off the dentist — just book it.' },
            { term: 'Catch up on', meaning: 'Do the things you missed.', example: 'I spent the weekend catching up on emails.' }
          ],
          dialogue: { title: 'Two coworkers sort out a problem', scene: 'Alex and Jordan talk through a bug report in the office.',
            lines: [
              { who: 'Alex', text: 'We still haven’t figured out why the checkout fails.' },
              { who: 'Jordan', text: 'I’ll look into the logs after lunch — can you come up with a quick fix meanwhile?' },
              { who: 'Alex', text: 'Maybe. By the way, I ran into the client at the grocery store yesterday.' },
              { who: 'Jordan', text: 'And? Did they put off the launch?' },
              { who: 'Alex', text: 'No — but they want us to catch up on the old tickets first.' },
              { who: 'Jordan', text: 'Fair enough. Let’s figure out the bug first, then clear the backlog.' }
            ] },
          practice: { task: 'Speak for 60 seconds: describe your last week at work using all six phrasal verbs.', tips: ['Say the full verb, not just the main word.', '“Run into” is only for chance meetings.', '“Catch up on” always takes a thing you missed.'] },
          takeaway: 'Phrasal verbs are everyday American English — figure out, look into, come up with.'
        },
        {
          id: 'c1-us-small-talk', title: 'American Small Talk & Social Vocabulary',
          intro: 'Small talk is how Americans build trust — the questions and replies that open every conversation.',
          items: [
            { term: 'How’s it going?', meaning: 'The standard American greeting — “how are you?”', example: 'Hey, how’s it going? Good to see you.' },
            { term: 'Nice to meet you.', meaning: 'The polite line on first meeting.', example: 'Nice to meet you — I’ve heard a lot about you.' },
            { term: 'What do you do?', meaning: 'Asking about someone’s job.', example: 'So, what do you do for a living?' },
            { term: 'Grab a coffee sometime?', meaning: 'A friendly invitation to meet again.', example: 'We should grab a coffee sometime and talk about the project.' },
            { term: 'Have a good one!', meaning: 'A warm goodbye — “have a good day”.', example: 'See you Monday — have a good one!' },
            { term: 'Long time no see.', meaning: 'Greeting someone you haven’t seen in a while.', example: 'Long time no see! How have you been?' }
          ],
          dialogue: { title: 'Meeting someone new at a conference', scene: 'Rachel meets Tom at a tech conference in San Francisco.',
            lines: [
              { who: 'Rachel', text: 'Hi, I’m Rachel. Nice to meet you.' },
              { who: 'Tom', text: 'Tom — nice to meet you too. How’s it going?' },
              { who: 'Rachel', text: 'Great — first day here. So, what do you do?' },
              { who: 'Tom', text: 'I run product at a startup in Austin. What about you?' },
              { who: 'Rachel', text: 'I’m an engineer in Seattle. We should grab a coffee sometime and swap notes.' },
              { who: 'Tom', text: 'Absolutely — have a good one, and I’ll find you after the keynote!' }
            ] },
          practice: { task: 'Speak for 60 seconds: introduce yourself to a stranger at a conference, using the six phrases.', tips: ['Open with “nice to meet you” and your name.', 'Ask “what do you do?” — Americans expect it.', 'Close with an invitation: “grab a coffee sometime?”'] },
          takeaway: 'Small talk is a skill, not small — it’s how every American relationship starts.'
        }
      ]
    },
    {
      id: 'c2-us-vocab', title: 'Module 6 — C2 US English Vocabulary', subtitle: 'Advanced American vocabulary',
      lessons: [
        {
          id: 'c2-us-business', title: 'Advanced American Business Vocabulary',
          intro: 'The precise business words that mark out a C2 speaker in an American boardroom.',
          items: [
            { term: 'Leverage', meaning: 'Use an advantage to get a bigger result.', example: 'We can leverage our brand to enter the US market.' },
            { term: 'Buy-in', meaning: 'Support and agreement from the people involved.', example: 'We need buy-in from the sales team before we change the pricing.' },
            { term: 'Stakeholder', meaning: 'Anyone with an interest in a project’s outcome.', example: 'Every stakeholder signed off on the new timeline.' },
            { term: 'Value proposition', meaning: 'The clear reason a customer should choose you.', example: 'Our value proposition is simple: half the cost, twice the speed.' },
            { term: 'Due diligence', meaning: 'Careful checks before a big decision or deal.', example: 'The investors did months of due diligence before signing.' },
            { term: 'Go-to-market', meaning: 'The plan for launching a product.', example: 'Our go-to-market plan starts with a free trial in Texas.' }
          ],
          dialogue: { title: 'Pitching the board in New York', scene: 'Karen pitches an expansion plan to the board.',
            lines: [
              { who: 'Karen', text: 'Our value proposition is simple: half the cost, twice the speed.' },
              { who: 'Board member', text: 'And the go-to-market plan?' },
              { who: 'Karen', text: 'We leverage our existing customers first, then expand state by state.' },
              { who: 'Board member', text: 'What about buy-in from the sales team?' },
              { who: 'Karen', text: 'Every stakeholder has signed off — the sales lead co-wrote the plan.' },
              { who: 'Board member', text: 'Did anyone do due diligence on the new market?' },
              { who: 'Karen', text: 'Three months of it. The numbers check out — I’ll send the full report tonight.' }
            ] },
          practice: { task: 'Speak for 60 seconds: pitch a new product to a board, using all six terms.', tips: ['Lead with the value proposition — one sentence.', 'Name the stakeholders who support you.', 'Close with the due diligence you’ve done.'] },
          takeaway: 'C2 business English is precise — leverage, buy-in, due diligence — each word does real work.'
        },
        {
          id: 'c2-us-formal-academic', title: 'US Academic & Formal Vocabulary',
          intro: 'Formal American English for papers, lectures, and serious debate.',
          items: [
            { term: 'Underscore', meaning: 'Emphasize the importance of something.', example: 'These results underscore the need for more research.' },
            { term: 'Nuance', meaning: 'A small but important difference in meaning.', example: 'The nuance here is that intent matters as much as outcome.' },
            { term: 'Paradigm shift', meaning: 'A fundamental change in how people think.', example: 'Remote work was a paradigm shift, not a passing trend.' },
            { term: 'Empirical evidence', meaning: 'Proof based on observation and data, not opinion.', example: 'We need empirical evidence, not just anecdotes.' },
            { term: 'Caveat', meaning: 'A warning or condition that limits a claim.', example: 'One caveat: the study only covered adults.' },
            { term: 'Substantiate', meaning: 'Support a claim with proof.', example: 'Can you substantiate that claim with data?' }
          ],
          dialogue: { title: 'A seminar debate at a US university', scene: 'Professor Lee discusses a study with graduate students.',
            lines: [
              { who: 'Prof. Lee', text: 'These results underscore the need for more research — but with one caveat.' },
              { who: 'Student', text: 'The caveat is the sample size?' },
              { who: 'Prof. Lee', text: 'Exactly. And the nuance matters: intent counts as much as outcome here.' },
              { who: 'Student', text: 'Can we substantiate that with empirical evidence?' },
              { who: 'Prof. Lee', text: 'We can. And if the data holds, this is a paradigm shift — not a passing trend.' },
              { who: 'Student', text: 'Then the claim stands — as long as we state the caveat clearly.' }
            ] },
          practice: { task: 'Speak for 60 seconds: argue for a research idea, using all six formal words.', tips: ['State your claim, then substantiate it.', 'Name the caveat before someone else does.', 'Use “underscore” to stress what matters most.'] },
          takeaway: 'Formal English is about precision — nuance, caveat, substantiate — words that pin meaning down.'
        },
        {
          id: 'c2-us-informal-slang', title: 'Nuanced American Informal Expressions',
          intro: 'The colorful informal phrases fluent Americans use — and the judgment to use them well.',
          items: [
            { term: 'Ballpark figure', meaning: 'A rough estimate, not an exact number.', example: 'Give me a ballpark figure — are we talking ten thousand or a hundred?' },
            { term: 'The elephant in the room', meaning: 'The big obvious problem nobody mentions.', example: 'Let’s address the elephant in the room: we’re over budget.' },
            { term: 'Throw someone under the bus', meaning: 'Blame someone else to save yourself.', example: 'Don’t throw the team under the bus — the delay was a group call.' },
            { term: 'Back to the drawing board', meaning: 'Start again from scratch after a failure.', example: 'The design flopped, so it’s back to the drawing board.' },
            { term: 'The whole nine yards', meaning: 'Everything, the full effort.', example: 'For the launch, we went the whole nine yards — ads, events, the works.' },
            { term: 'Cut corners', meaning: 'Do something cheaply by skipping steps.', example: 'If we cut corners on testing, users will pay for it.' }
          ],
          dialogue: { title: 'A frank talk after a failed launch', scene: 'Chris and Dana debrief a product launch that flopped.',
            lines: [
              { who: 'Chris', text: 'Okay — the elephant in the room: we cut corners on testing.' },
              { who: 'Dana', text: 'True. But let’s not throw the design team under the bus — we all signed off.' },
              { who: 'Chris', text: 'Fair. Give me a ballpark figure for the fix — days or weeks?' },
              { who: 'Dana', text: 'Two weeks, if we go the whole nine yards this time.' },
              { who: 'Chris', text: 'Then it’s back to the drawing board on Monday — properly this time.' },
              { who: 'Dana', text: 'Agreed. No shortcuts, no blame — just the fix.' }
            ] },
          practice: { task: 'Speak for 60 seconds: debrief a project that went wrong, using three of these expressions.', tips: ['Use “the elephant in the room” to name the real issue.', '“Back to the drawing board” softens bad news.', 'Never use “throw someone under the bus” about a real person in the room.'] },
          takeaway: 'Informal C2 English is colorful — but the skill is knowing when it fits and when it doesn’t.'
        },
        {
          id: 'c2-us-media-news', title: 'US Media & News Vocabulary',
          intro: 'How Americans talk about the news — the vocabulary of headlines, interviews, and the media.',
          items: [
            { term: 'Breaking news', meaning: 'Important news happening right now.', example: 'We interrupt this program for breaking news from Washington.' },
            { term: 'Sound bite', meaning: 'A short, memorable quote from a speech.', example: 'The whole campaign was built on one sound bite.' },
            { term: 'Spin', meaning: 'Presenting facts in a way that favors one side.', example: 'The company tried to spin the layoffs as a “restructuring”.' },
            { term: 'Off the record', meaning: 'Said privately, not to be quoted.', example: 'Off the record, the deal is almost done.' },
            { term: 'Fact-check', meaning: 'Verify claims against the evidence.', example: 'Always fact-check a viral post before you share it.' },
            { term: 'Going viral', meaning: 'Spreading fast online.', example: 'The video went viral overnight — ten million views.' }
          ],
          dialogue: { title: 'Inside a newsroom in Washington', scene: 'An editor and a reporter plan the evening broadcast.',
            lines: [
              { who: 'Editor', text: 'We lead with the breaking news from Washington — then the interview.' },
              { who: 'Reporter', text: 'The senator gave us a great sound bite — “we will not back down”.' },
              { who: 'Editor', text: 'Careful with the spin — fact-check every claim before it airs.' },
              { who: 'Reporter', text: 'Off the record, her staff says the deal is almost done.' },
              { who: 'Editor', text: 'Then keep it off the record until it’s confirmed.' },
              { who: 'Reporter', text: 'And the clip from yesterday is going viral — ten million views already.' }
            ] },
          practice: { task: 'Speak for 60 seconds: present a news story like a TV anchor, using four of these terms.', tips: ['Open with “breaking news” only for real urgency.', 'Use “fact-check” to show you verify, not just repeat.', 'Keep “off the record” for things you truly won’t quote.'] },
          takeaway: 'News vocabulary is power vocabulary — spin, sound bite, fact-check — learn to hear it, not just use it.'
        },
        {
          id: 'c2-us-persuasive', title: 'Advanced Persuasive American Expressions',
          intro: 'The high-impact phrases that move an American audience — in a pitch, a debate, or a negotiation.',
          items: [
            { term: 'Here’s the deal.', meaning: 'Introducing the plain truth of a situation.', example: 'Here’s the deal: we either ship this month or lose the contract.' },
            { term: 'Make no mistake — …', meaning: 'Stress that you mean this seriously.', example: 'Make no mistake — this is the hardest decision we’ve faced.' },
            { term: 'The fact of the matter is …', meaning: 'Stating the core truth plainly.', example: 'The fact of the matter is, users don’t care about features — they care about speed.' },
            { term: 'Let’s be clear: …', meaning: 'Removing all doubt before your point.', example: 'Let’s be clear: nobody is losing their job over this.' },
            { term: 'Here’s what it comes down to.', meaning: 'Reducing a complex issue to its core.', example: 'Here’s what it comes down to: trust. Do our users trust us?' },
            { term: 'Don’t take my word for it — …', meaning: 'Inviting proof instead of trust.', example: 'Don’t take my word for it — ask the customers who switched.' }
          ],
          dialogue: { title: 'Closing a deal in New York', scene: 'Maya makes her final pitch to a client.',
            lines: [
              { who: 'Maya', text: 'Here’s the deal: you need this shipped by March, and we can do it.' },
              { who: 'Client', text: 'Your competitors promise the same thing.' },
              { who: 'Maya', text: 'The fact of the matter is, they’ve never shipped on time. We have — three years running.' },
              { who: 'Client', text: 'And the price?' },
              { who: 'Maya', text: 'Let’s be clear: the price covers support for a full year. Make no mistake — that’s worth more than a discount.' },
              { who: 'Client', text: 'So what does it come down to?' },
              { who: 'Maya', text: 'Here’s what it comes down to: trust. Don’t take my word for it — ask the customers who switched.' }
            ] },
          practice: { task: 'Speak for 60 seconds: close a deal with a skeptical client, using four of these expressions.', tips: ['Open with “here’s the deal” to frame the truth.', 'Use “make no mistake” once — it loses power if repeated.', 'End with proof: “don’t take my word for it”.'] },
          takeaway: 'Persuasion at C2 is framing — here’s the deal, make no mistake, here’s what it comes down to.'
        }
      ]
    },
{
      id: 'c1-articulation', title: 'Module 7 — Articulation & Confident Speaking', subtitle: 'Clear voice, confident phrases',
      lessons: [
        {
          id: 'c1-art-slow-clear', title: 'Slow Down and Breathe Clearly',
          intro: 'Clear speech starts with pace and breath — slow down, breathe deep, finish every word.',
          items: [
            { term: 'Slow down on purpose', meaning: 'Fast talking is the top cause of unclear speech — words crash together and the audience falls behind.', example: 'Read this line aloud slowly: “We will launch in March, and we will support every customer.”', source: 'Marco Polito, voice coach' },
            { term: 'Belly breathing', meaning: 'Breathe from the stomach, not the chest, so you have the air to power a full sentence.', example: 'Put a hand on your stomach: when you breathe in, your stomach should push out, not your shoulders up.', source: 'Marco Polito, voice coach' },
            { term: 'Open your mouth more', meaning: 'Mumbling happens when the jaw barely moves — open it a little wider and speech sounds crisp.', example: 'Read a sentence aloud with a slightly wider mouth than usual: it feels strange, but it sounds clear.', source: 'Marco Polito, voice coach' },
            { term: 'Finish your words', meaning: 'Land the end of every word — endings carry meaning, and finishing them sounds sharp.', example: 'Say “going”, not “goin’” — over-pronounce the final consonants in a short paragraph.', source: 'Marco Polito, voice coach' },
            { term: 'Strategic pausing', meaning: 'Confident speakers pause; nervous speakers fill every gap with “um”.', example: 'Pause two to three seconds after a key point, and half a second instead of “um”.', source: 'Marco Polito, voice coach' },
            { term: 'Cut the filler words', meaning: '“Um”, “like” and “you know” blur your message — replace them with a pause.', example: 'Record a two-minute talk and count: under four fillers a minute is a good target.', source: 'Marco Polito, voice coach' }
          ],
          dialogue: { title: 'A slow, clear update', scene: 'Sara practises a slow update with David before the team meeting.',
            lines: [
              { who: 'Sara', text: 'I am going to slow down on purpose today. We will launch in March, and we will support every customer.' },
              { who: 'David', text: 'Good — take a belly breath first. You sound calmer already.' },
              { who: 'Sara', text: 'The price stays the same. I will finish my words: the price stays the same.' },
              { who: 'David', text: 'Nice. Now pause after the key point… there. That lands much better.' },
              { who: 'Sara', text: 'And no fillers. If I feel an “um” coming, I will pause instead.' },
              { who: 'David', text: 'Exactly. Clear and slow beats fast and muddled every time.' }
            ] },
          practice: { task: 'Read a paragraph aloud at a pace that feels almost too slow, then record it and listen back.', tips: ['Aim for about 130–140 words a minute — to your listener it sounds calm, not slow.', 'Breathe from the belly before your first sentence: three slow breaths, shoulders still.', 'Record yourself and count your fillers: under four a minute is a good target.'] },
          takeaway: 'Clarity is pace plus breath — slow down, breathe from the belly, finish your words.'
        },
        {
          id: 'c1-art-project-voice', title: 'Project Your Voice',
          intro: 'Make your voice carry to the back wall — warm up, project, and vary pace, volume and pitch.',
          items: [
            { term: 'The 60-second vocal warm-up', meaning: 'Warm up your voice before an important talk, like an athlete stretches before a run.', example: 'Lip trills for 15 seconds, low humming for 20, then “Red leather, yellow leather” three times.', source: 'Marco Polito, voice coach' },
            { term: 'Project your voice', meaning: 'Projection is breath, not shouting — push the sound out with belly air, throat relaxed.', example: 'Think “carry”, not “yell” — send the sound to the back wall of the room.', source: 'Marco Polito, voice coach' },
            { term: 'Posture', meaning: 'A slouched body folds your lungs; an open body lets air move freely.', example: 'Stand or sit one inch taller than feels normal — posture changes confidence fast.', source: 'Marco Polito, voice coach' },
            { term: 'Vary pace, volume and pitch', meaning: 'Change one of the three at each new idea, or the audience stops listening.', example: 'Slow down for key points and numbers; speed up for stories and background.', source: 'Marco Polito, voice coach' },
            { term: 'Thought groups', meaning: 'Divide speech into short chunks of meaning, with pauses between them.', example: 'Pause after a main idea, before an important result, and between list items — never in the middle of a phrase.', source: 'LangLibra, speaking guide' },
            { term: 'Pause and breathe before you speak up', meaning: 'A pause centres you: it strengthens your voice so you speak with full conviction.', example: 'Before you speak, pause and ask: “If one other person has the same question, am I willing to ask for them?”', source: 'Harvard Business Review' }
          ],
          dialogue: { title: 'Warming up before the keynote', scene: 'David coaches Sara before her keynote.',
            lines: [
              { who: 'David', text: 'Sixty seconds: lip trills, then hum, then “Red leather, yellow leather”.' },
              { who: 'Sara', text: 'Done. Now I will stand one inch taller and project — carry, not yell.' },
              { who: 'David', text: 'Good. Vary it now: slower for the key number, faster for the story.' },
              { who: 'Sara', text: 'The key number is twelve percent. [pause] The story is how we got there.' },
              { who: 'David', text: 'Perfect — thought groups. Pause between the ideas, never inside one.' },
              { who: 'Sara', text: 'And before I speak up in the Q&A, I will pause and breathe first.' }
            ] },
          practice: { task: 'Deliver a 60-second opening twice: once flat, once varying pace, volume and pitch at each new idea.', tips: ['Falling pitch at the end makes a statement sound certain; save rising pitch for real questions.', 'Burn off adrenaline before you go on: three cycles of deep breathing, then a brisk walk.', 'If your throat hurts after speaking, you are pushing from the wrong place — breathe deeper, not louder.'] },
          takeaway: 'A voice that carries is a voice that varies — warm up, project, and change one thing at each new idea.'
        },
        {
          id: 'c1-art-meetings-1', title: 'Speaking Up in Meetings',
          intro: 'Claim your turn in a meeting with confidence — buy time, disagree gracefully, lead with the answer.',
          items: [
            { term: 'I will need to look into that further, but here is what I know.', meaning: 'Buy time without sounding lost: admit the gap, then give what you do know.', example: 'I will need to look into that further, but here is what I know: the delay came from the supplier, not from our team.', source: 'Harvard Business Review' },
            { term: 'That is an interesting perspective. I see it slightly differently based on my experience.', meaning: 'Disagree without starting a fight: acknowledge first, then offer your view.', example: 'That is an interesting perspective. I see it slightly differently based on my experience with the last rollout.', source: 'Harvard Business Review' },
            { term: 'I have identified three options for addressing this, and I recommend option two because…', meaning: 'Show you did the thinking: options plus a clear recommendation.', example: 'I have identified three options for addressing this, and I recommend option two because it costs the least and ships fastest.', source: 'Harvard Business Review' },
            { term: 'Building on what Priya said…', meaning: 'Enter the discussion by connecting to someone else’s point instead of starting cold.', example: 'Building on what Priya said, the risk is not the budget — it is the timeline.', source: 'Harvard Business Review' },
            { term: 'What is one thing we could do differently to improve this outcome?', meaning: 'Move a stuck meeting forward with a single forward-looking question.', example: 'What is one thing we could do differently to improve this outcome next quarter?', source: 'Harvard Business Review' },
            { term: 'Let me make sure I understand correctly…', meaning: 'Slow the room down and check you heard the point right before you answer it.', example: 'Let me make sure I understand correctly: you want the launch in March, not May?', source: 'Harvard Business Review' }
          ],
          dialogue: { title: 'Opening the weekly meeting', scene: 'Sara opens the team meeting with a clear goal.',
            lines: [
              { who: 'Sara', text: 'Before we dive in, I’d like to clarify the goal of this meeting: are we deciding, or just updating?' },
              { who: 'David', text: 'Deciding. The launch date is the decision.' },
              { who: 'Sara', text: 'Let’s start with the key takeaway here, and we’ll build from there: the client is happy, and the delay is ours.' },
              { who: 'David', text: 'Fair enough. What are our options?' },
              { who: 'Sara', text: 'I have identified three options for addressing this, and I recommend option two because it costs the least and ships fastest.' },
              { who: 'David', text: 'Building on what Sara said, option two also keeps support free for the first month.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a meeting, state the goal, and give your recommendation first.', tips: ['Open with your recommendation — say the answer first, then the reasons.', 'Connect to someone else’s point instead of starting cold: “Building on what Priya said…”', 'End with a forward question: “What is one thing we could do differently?”'] },
          takeaway: 'In meetings, lead with the answer and connect to what others said — the room listens to speakers with a point.'
        },
        {
          id: 'c1-art-meetings-2', title: 'Handling Tough Moments in Meetings',
          intro: 'Keep a difficult exchange open — name the feeling, ask what would move them, steer back on track.',
          items: [
            { term: 'I have a few points to make.', meaning: 'Announce that you are about to speak at length, so nobody cuts you off after the first sentence.', example: 'I have a few points to make on the hiring plan, starting with the budget.', source: 'Harvard Business Review' },
            { term: 'I’d love your full attention, if possible.', meaning: 'Ask for the room’s focus directly instead of talking over distracted colleagues.', example: 'I’d love your full attention, if possible — this decision affects all three teams.', source: 'Amy Gallo, Harvard Business Review' },
            { term: 'I hear you’re concerned about the timeline. What if we moved the launch by a week?', meaning: 'Answer a worry with a hypothetical instead of a defence.', example: 'I hear you’re concerned about the timeline. What if we moved the launch by a week?', source: 'Amy Gallo, Harvard Business Review' },
            { term: 'You may be right, but I’d like to understand more.', meaning: 'Keep a difficult exchange open when you disagree but do not want to escalate.', example: 'You may be right, but I’d like to understand more about why the client rejected the proposal.', source: 'Amy Gallo, Harvard Business Review' },
            { term: 'I have a completely different perspective, but clearly you think this is unfair, so how can we fix this?', meaning: 'Name the disagreement and the other person’s feeling, then turn to a fix.', example: 'I have a completely different perspective, but clearly you think this is unfair, so how can we fix this?', source: 'Amy Gallo, Harvard Business Review' },
            { term: 'I’m not sure how this connects to what we’ve been talking about. Can you help me make the connection?', meaning: 'Gently pull a derailed discussion back on track without accusing anyone.', example: 'I’m not sure how this connects to what we’ve been talking about. Can you help me make the connection?', source: 'Amy Gallo, Harvard Business Review' }
          ],
          dialogue: { title: 'A disagreement about the deadline', scene: 'Sara and David disagree about a fixed deadline — and keep it open.',
            lines: [
              { who: 'Sara', text: 'I’d like to give my reaction to what you’ve said so far, and see what you think.' },
              { who: 'David', text: 'Go ahead. I have a few points to make too.' },
              { who: 'Sara', text: 'This may be more my perception than yours, but when you said the deadline was fixed, I felt cornered.' },
              { who: 'David', text: 'I hear you. You may be right, but I’d like to understand more — what would work instead?' },
              { who: 'Sara', text: 'Is there anything I can say or do that might convince you to consider other options here?' },
              { who: 'David', text: 'Yes — show me the cost of a one-week move, and I will take it to the client.' }
            ] },
          practice: { task: 'Speak for 60 seconds: disagree with a colleague’s plan without escalating — name the feeling, then ask for the fix.', tips: ['Headline first, like a CEO: “Margins will be a third lower. We’re investing in tech and marketing.”', 'Use “and” instead of “but”: “You mentioned that we need a bigger team. And I’m concerned that will draw resources away from support. What are our options here?”', 'Answer a worry with a hypothetical instead of a defence: “What if we moved the launch by a week?”'] },
          takeaway: 'Tough meetings stay open when you name the feeling and ask for the fix instead of pushing harder.'
        },
        {
          id: 'c1-art-talks-1', title: 'Opening a Public Talk',
          intro: 'Open with stories and short lines the audience can carry out of the room.',
          items: [
            { term: 'Today I want to tell you three stories from my life.', meaning: 'Open with stories, not an agenda slide: the audience leans in for a story.', example: 'Today I want to tell you three stories from my life. That’s it. No big deal. Just three stories.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Stay hungry. Stay foolish.', meaning: 'Close with a short line the audience can carry out of the room.', example: 'Stay hungry. Stay foolish. Thank you all very much.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Your time is limited, so don’t waste it living someone else’s life.', meaning: 'A direct second-person line lands harder than a general statement.', example: 'Your time is limited, so don’t waste it living someone else’s life.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Don’t let the noise of other people’s opinions drown out your own inner voice.', meaning: 'Use a vivid verb (“drown out”) to make an abstract point physical.', example: 'Don’t let the noise of other people’s opinions drown out your own inner voice.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'You’ve got to find what you love.', meaning: 'Short, plain sentences sound certain; long ones sound unsure.', example: 'You’ve got to find what you love. And that is as true for your work as it is for your lovers.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Don’t settle.', meaning: 'Two words, repeated, can carry a whole talk’s message.', example: 'If you haven’t found it yet, keep looking. Don’t settle.', source: 'Steve Jobs, Stanford, 12 June 2005' }
          ],
          dialogue: { title: 'Rehearsing an opening', scene: 'Sara rehearses her talk opening with David.',
            lines: [
              { who: 'Sara', text: 'I keep opening with the agenda. It feels flat.' },
              { who: 'David', text: 'Go in with the mindset of a mentor. Ask yourself: what can I give them?' },
              { who: 'Sara', text: 'A story, then. Today I want to tell you three stories from my life.' },
              { who: 'David', text: 'Better. Your goal is to immediately grab their attention and draw them in — the first two minutes decide the talk.' },
              { who: 'Sara', text: 'And stories wrap information in meaning — one customer, one midnight call, and the fix it caused.' },
              { who: 'David', text: 'That’s the opening. Short lines, one story, and you are in.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a talk with one story, not an agenda slide.', tips: ['Tell the audience where you are taking them: “I’m going to talk you through our launch — first the plan, then the results.”', 'Keep sentences short and plain — short sentences sound certain.', 'End the opening on a line they can carry out: “Stay hungry. Stay foolish.”'] },
          takeaway: 'A talk opens with a story, not an agenda — short plain lines land hardest.'
        },
        {
          id: 'c1-art-talks-2', title: 'Structuring a Talk That Lands',
          intro: 'Give the audience a journey, a mentor’s mindset, and a map they can follow.',
          items: [
            { term: 'The audacity of hope!', meaning: 'End a section on a phrase that names your whole idea in three words.', example: 'Hope in the face of difficulty. Hope in the face of uncertainty. The audacity of hope!', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'Do we participate in a politics of cynicism or do we participate in a politics of hope?', meaning: 'A real question to the room forces the audience to choose, and to listen.', example: 'Do we participate in a politics of cynicism or do we participate in a politics of hope?', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'Tonight is a particular honor for me because — let’s face it — my presence on this stage is pretty unlikely.', meaning: 'Admit the obvious about yourself before the audience thinks it; honesty builds trust fast.', example: 'Tonight is a particular honor for me because — let’s face it — my presence on this stage is pretty unlikely.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'I still have a dream. It is a dream deeply rooted in the American dream.', meaning: 'Repeat your key line with a small change each time; repetition makes a line memorable.', example: 'I still have a dream. It is a dream deeply rooted in the American dream.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'I have a dream that my four little children will one day live in a nation where they will not be judged by the color of their skin but by the content of their character.', meaning: 'Make the abstract concrete: one image carries the whole idea.', example: 'I have a dream that my four little children will one day live in a nation where they will not be judged by the color of their skin but by the content of their character.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'Take your audience on a journey.', meaning: 'Frame the talk as a journey with a destination, not a list of points.', example: 'Today I’ll take you from the problem we found in March to the fix we’re shipping next week.', source: 'Nick Morgan, Harvard Business Review' }
          ],
          dialogue: { title: 'Mapping the middle of a talk', scene: 'Sara maps her talk with David before the big day.',
            lines: [
              { who: 'Sara', text: 'My middle is just numbers. The audience will stop listening.' },
              { who: 'David', text: 'Every slide should tell a story. This slide is the story of one customer, and what her refund taught us.' },
              { who: 'Sara', text: 'And I can talk passionately about this company because I believe in this company — and here’s the proof.' },
              { who: 'David', text: 'Good. Before the big talk, ask three questions: how will they receive it? What do they care about? And what am I trying to compel them to do?' },
              { who: 'Sara', text: 'Then I take them on a journey — from the problem in March to the fix next week.' },
              { who: 'David', text: 'One journey, one idea per section, and a map they can follow.' }
            ] },
          practice: { task: 'Speak for 60 seconds: map a talk out loud — three points, named up front, in order.', tips: ['Map the talk out loud: “I’ll be covering three different ways in which we plan to do this: first, the price; second, the timing; third, the team.”', 'Repeat your key line with a small change each time — repetition is what makes it memorable.', 'Power posing: two minutes alone in an expansive posture before you speak primes confidence.'] },
          takeaway: 'Structure is a gift to the audience — a journey, a map, and one idea per section.'
        },
        {
          id: 'c1-art-stage-1', title: 'Recovering on Stage',
          intro: 'Mistakes on stage are recoverable — restart cleanly, joke lightly, and carry on.',
          items: [
            { term: 'Let’s start this whole thing again!', meaning: 'If you lose your place on stage, restart cleanly instead of apologising for a minute.', example: 'Let’s start this whole thing again!', source: 'Anika Larsen, Broadway, 2014' },
            { term: 'I forgot the words — who knows the words?', meaning: 'Admit a slip lightly and invite the room in; the audience becomes your ally, not your judge.', example: 'I forgot the words — who knows the words?', source: 'Adele, on stage' },
            { term: 'At least you know I’m singing live.', meaning: 'A small joke after a mistake turns a slip into a moment the audience enjoys.', example: 'At least you know I’m singing live.', source: 'Adele, on stage' },
            { term: 'Oh, I see what I’m meant to say.', meaning: 'When you lose your place, laugh, find it, and carry on — do not turn it into a crisis.', example: 'Oh, I see what I’m meant to say.', source: 'Glenn Close, Academy Awards' },
            { term: 'Should’ve done a rehearsal.', meaning: 'Self-deprecating humour after a stumble wins the room back in one line.', example: 'Should’ve done a rehearsal.', source: 'Timothée Chalamet, SAG Awards 2025' },
            { term: 'Tell ’em about the dream, Martin!', meaning: 'Listen to the room: sometimes the audience tells you which of your lines matters most.', example: 'Tell ’em about the dream, Martin!', source: 'Mahalia Jackson, March on Washington, 1963' }
          ],
          dialogue: { title: 'A slip in the middle of a song', scene: 'Sara forgets her lines on stage and recovers.',
            lines: [
              { who: 'Sara', text: 'I forgot the words — who knows the words?' },
              { who: 'Audience', text: 'We do! Keep going!' },
              { who: 'Sara', text: 'At least you know I’m singing live.' },
              { who: 'David', text: 'See? I’m going to be fine. I am passionate about this topic — say it to yourself before you go on.' },
              { who: 'Sara', text: 'And you don’t look as bad as you feel. The room barely saw the slip.' },
              { who: 'David', text: 'Most often the audience is rooting for you. They want you to succeed — so carry on.' }
            ] },
          practice: { task: 'Speak for 60 seconds: lose your place on purpose, then recover with one clean line.', tips: ['When a filler is coming, pause instead — a silent gap always sounds smarter than “um”.', 'Restart cleanly: “Let’s start this whole thing again!” beats a minute of apology.', 'Remember the room wants you to succeed — speak to allies, not judges.'] },
          takeaway: 'The audience forgives a slip in seconds — recover cleanly and the room moves on with you.'
        },
        {
          id: 'c1-art-stage-2', title: 'Calm on Stage',
          intro: 'Calm is contagious — open with grace, slow down on purpose, and trust the room.',
          items: [
            { term: 'Comfort is contagious on stage.', meaning: 'If you stay calm after a mistake, the audience stays calm too.', example: 'Comfort is contagious on stage — the room takes its cue from you.', source: 'Tricia Brouk, speech strategist' },
            { term: 'The goal is to deliver the message, not to be flawless.', meaning: 'Say this to yourself before you go on: perfection is not the job.', example: 'The goal is to deliver the message, not to be flawless.', source: 'Tricia Brouk, speech strategist' },
            { term: 'I am honored to be with you today at your commencement from one of the finest universities in the world.', meaning: 'Open with grace and gratitude; it settles both you and the room.', example: 'I am honored to be with you today at your commencement from one of the finest universities in the world.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'That’s it. No big deal. Just three stories.', meaning: 'Lower the stakes out loud: a small promise is easier to keep than a grand one.', example: 'Today I want to tell you three stories from my life. That’s it. No big deal. Just three stories.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Thank you so much.', meaning: 'Two words of thanks, said first, buy you a calm opening.', example: 'Thank you so much. Thank you so much.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'I have a dream today.', meaning: 'When a line lands, repeat it: the repeat is what the audience remembers.', example: 'I have a dream today.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' }
          ],
          dialogue: { title: 'A calm opening', scene: 'Sara opens her talk with grace and a slow, clear voice.',
            lines: [
              { who: 'Sara', text: 'Thank you so much. I am honored to be with you today.' },
              { who: 'David', text: 'Slow down on purpose — to your listener it sounds calm and confident, not slow.' },
              { who: 'Sara', text: 'The goal is to deliver the message, not to be flawless. So here it is, plainly.' },
              { who: 'David', text: 'Good. Silence is not empty — a two-second pause lets the point land.' },
              { who: 'Sara', text: 'Aim your voice at the back wall of the room, keep your head up, and the whole room will hear you.' },
              { who: 'David', text: 'That’s it. No big deal. Just three stories — and you have already begun.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a talk with thanks, then one slow, clear sentence.', tips: ['Use positive self-talk before you go on: “I’m going to be fine. I am passionate about this topic.”', 'Project with breath, not force: think “carry”, not “yell”.', 'Pause after your key point — silence gives it weight.'] },
          takeaway: 'Calm on stage is a skill — gratitude first, pauses instead of fillers, and the room roots for you.'
        },
        {
          id: 'c1-art-present-1', title: 'Opening a Customer Presentation',
          intro: 'Open a customer presentation with a greeting, a hook, and a promise of the fix.',
          items: [
            { term: 'Good morning, everyone. Thanks for coming.', meaning: 'Greet the room first; it buys you two calm seconds before the content starts.', example: 'Good morning, everyone. Thanks for coming.', source: 'TalkNative' },
            { term: 'I’m Sara, and I lead the customer team.', meaning: 'Name plus role in one short line; no long introduction.', example: 'I’m Sara, and I lead the customer team.', source: 'TalkNative' },
            { term: 'Last month, one in four calls went unanswered.', meaning: 'Hook with one surprising fact, then promise the fix.', example: 'Last month, one in four calls went unanswered. Today I’ll show you how we fix that.', source: 'TalkNative' },
            { term: 'Today I’d like to show you how we can fix that.', meaning: 'State the purpose as a promise to the customer, not a topic.', example: 'Today I’d like to show you how we can fix that.', source: 'TalkNative' },
            { term: 'I’ll cover three things: the problem, our plan and the cost.', meaning: 'Map the talk in one sentence so the customer knows where you are going.', example: 'I’ll cover three things: the problem, our plan and the cost.', source: 'TalkNative' },
            { term: 'I want to start by sharing an anecdote from our last campaign.', meaning: 'Open with a short real story; it engages the customer before any data.', example: 'I want to start by sharing an anecdote from our last campaign — one customer, one phone call, one fix.', source: 'Promova' }
          ],
          dialogue: { title: 'The first two minutes', scene: 'Sara opens a customer presentation.',
            lines: [
              { who: 'Sara', text: 'Good morning, everyone. Thanks for coming. It’s a pleasure to be here today to talk about innovation in remote collaboration.' },
              { who: 'Client', text: 'Good morning, Sara. What are we looking at today?' },
              { who: 'Sara', text: 'Today, I’m here to discuss how our new marketing strategy can increase ROI.' },
              { who: 'Client', text: 'That’s what we need to hear.' },
              { who: 'Sara', text: 'Let’s begin with a look at the market trends over the past year — then the plan, then the cost.' },
              { who: 'Client', text: 'Clear. Go ahead.' }
            ] },
          practice: { task: 'Speak for 60 seconds: open a customer presentation — greet, hook with one fact, promise the fix.', tips: ['Promise a guided tour: “Today, I’d like to walk you through our key ideas.”', 'Say the benefit in the opening line, not three slides later.', 'Keep the introduction to one line: name plus role.'] },
          takeaway: 'A customer presentation opens with the benefit, not the background — greet, hook, promise.'
        },
        {
          id: 'c1-art-present-2', title: 'Handling Customer Questions',
          intro: 'Answer questions with confidence — clarify first, buy thinking time honestly, never invent a number.',
          items: [
            { term: 'Sorry, could you repeat the question?', meaning: 'Asking for a repeat is confident, not weak: it shows you want to answer the real question.', example: 'Sorry, could you repeat the question? I want to make sure I answer the right one.', source: 'TalkNative' },
            { term: 'Just to check, are you asking about the cost or the timing?', meaning: 'Clarify a vague question before you answer it.', example: 'Just to check, are you asking about the cost or the timing?', source: 'TalkNative' },
            { term: 'Good question. Let me think for a second.', meaning: 'Buy thinking time honestly instead of filling the gap with words.', example: 'Good question. Let me think for a second.', source: 'TalkNative' },
            { term: 'That’s a fair question, here’s how I’d address it.', meaning: 'Validate the question, then answer it directly.', example: 'That’s a fair question, here’s how I’d address it: we start with a two-week pilot.', source: 'Nadine Hammoud, business English coach' },
            { term: 'I don’t have that number with me. I’ll email it to you today.', meaning: 'Never invent a number on stage; promise the answer and keep the promise.', example: 'I don’t have that number with me. I’ll email it to you today.', source: 'TalkNative' },
            { term: 'Let’s recap the key takeaways.', meaning: 'Close by repeating the two or three things the customer must remember.', example: 'Let’s recap the key takeaways: faster answers, lower cost, happier customers.', source: 'TalkRight English' }
          ],
          dialogue: { title: 'Questions after the pitch', scene: 'Sara fields customer questions after her presentation.',
            lines: [
              { who: 'Client', text: 'What does the pilot cost, and how fast can we start?' },
              { who: 'Sara', text: 'Just to check, are you asking about the cost or the timing?' },
              { who: 'Client', text: 'Both, really.' },
              { who: 'Sara', text: 'Good question. Let me think for a second. Moving on to the pricing — this is where the savings show up.' },
              { who: 'Client', text: 'And the churn chart — what does it mean?' },
              { who: 'Sara', text: 'As you can see here, usage doubled after the March update. Let me give you a quick example: one store cut wait times in half in a week.' }
            ] },
          practice: { task: 'Speak for 60 seconds: answer three customer questions — clarify, think out loud, close with a recap.', tips: ['Say what the chart means, not just what it shows: “This chart highlights an important trend.”', 'Close by repeating the two or three things the customer must remember.', 'Never invent a number on stage; promise the answer and keep the promise.'] },
          takeaway: 'Questions are the customer’s turn to speak — clarify, think out loud, and promise what you don’t know.'
        }
      ]
    },
{
      id: 'c1-stories', title: 'Module 8 — Stories of Great Speakers', subtitle: 'Ten speeches that teach speaking',
      lessons: [
        {
          id: 'c1-story-jobs', title: 'Steve Jobs: Three Stories, No Slides',
          intro: 'How three honest stories beat an hour of slides at Stanford in 2005.',
          story: {
            title: 'Three stories, no slides',
            text: 'A year after a cancer diagnosis, and a year before the first iPhone, Steve Jobs stood before Stanford’s graduating class of 2005 in jeans and sandals under his robe. He opened with a line that lowered every expectation in the room: “Today I want to tell you three stories from my life. That’s it. No big deal. Just three stories.” The first story was about connecting the dots: dropping out of Reed College, then drifting into a calligraphy class that, years later, shaped the Macintosh’s typography. The second was about love and loss: being fired from Apple at 30, the company he had founded — “I was rejected, but I was still in love” — and how that rejection freed him to start over. The third was about death, and the line he had read at 17: “If you live each day as if it was your last, someday you’ll most certainly be right.” He closed with the farewell words from the final issue of the Whole Earth Catalog: “Stay Hungry. Stay Foolish.” The speech has been watched over a hundred million times.',
            reference: 'Steve Jobs, Commencement Address, Stanford University, 12 June 2005 — transcript as published by Stanford Report and reproduced on American Rhetoric and Entrepreneur.'
          },
          items: [
            { term: 'Connecting the dots', meaning: 'Seeing how past events led to where you are now.', example: 'Looking back, I can see how the calligraphy class connected the dots to the Macintosh.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'I was rejected, but I was still in love', meaning: 'Losing something does not end your passion for it.', example: 'Fired at 30, Jobs said: I was rejected, but I was still in love.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'If you live each day as if it was your last', meaning: 'Treat each day as precious, because one day it will be your last.', example: 'If you live each day as if it was your last, someday you’ll most certainly be right.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Stay hungry. Stay foolish.', meaning: 'Keep wanting more, and stay willing to look foolish.', example: 'Stay hungry. Stay foolish. Thank you all very much.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'The Whole Earth Catalog', meaning: 'The counterculture catalogue whose final issue gave Jobs his closing words.', example: 'On the back cover of the final Whole Earth Catalog were the words: Stay Hungry. Stay Foolish.', source: 'Steve Jobs, Stanford, 12 June 2005' },
            { term: 'Typography', meaning: 'The art of designing type — Jobs’s calligraphy class shaped the Mac’s.', example: 'The Mac was the first computer with beautiful typography.', source: 'Steve Jobs, Stanford, 12 June 2005' }
          ],
          practice: { task: 'Tell a 60-second story from your own life — one idea, one honest detail.', tips: ['Open with the story, not the point: “Today I want to tell you three stories from my life.”', 'Keep it to three stories, one idea each — an hour of slides loses to one honest story.', 'Close on a short line they can carry out: “Stay hungry. Stay foolish.”'] },
          takeaway: 'Structure a talk around stories, not points — three honest stories, one idea each, beat an hour of slides.'
        },
        {
          id: 'c1-story-king', title: 'Martin Luther King Jr.: The Line That Wasn’t in the Notes',
          intro: 'How a shout from Mahalia Jackson changed the most famous speech in America.',
          story: {
            title: 'The line that wasn’t in the notes',
            text: 'On 28 August 1963, Martin Luther King Jr. stood on the steps of the Lincoln Memorial before some 250,000 people at the March on Washington. He had a prepared text, drafted with his advisers Clarence Jones and Stanley Levison. His adviser had even talked him out of the “dream” language, which King had used in earlier sermons without much effect. The speech was going well but, by his own later admission, it lacked punch. Then gospel singer Mahalia Jackson, who had sung just before him and knew his repertoire as well as he knew hers, called out from behind the podium: “Tell ’em about the dream, Martin!” King looked up, nodded, put his script to one side, grabbed the lectern — and began to speak without notes. “I have a dream that one day this nation will rise up and live out the true meaning of its creed,” he said, and the crowd rose with him. Everything after that was spontaneous, and it became the most famous passage in American public speaking.',
            reference: '“I Have a Dream”, March on Washington, 28 August 1963 — Wikipedia, History.com, PRSA, and the ABA Journal account of Clarence Jones’s recollection.'
          },
          items: [
            { term: 'Live out the true meaning of its creed', meaning: 'Make a country’s promise real in practice.', example: 'I have a dream that one day this nation will rise up and live out the true meaning of its creed.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'The content of their character', meaning: 'Who a person is inside, not the colour of their skin.', example: 'Not judged by the color of their skin but by the content of their character.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'Put his script to one side', meaning: 'Abandon the prepared text and speak freely.', example: 'King put his script to one side and began to speak without notes.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'Without notes', meaning: 'Speaking freely, not reading from a script.', example: 'Everything after that was spontaneous — he spoke without notes.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'Read the room', meaning: 'Sense what the audience needs in the moment.', example: 'King read the room — and Mahalia Jackson read it too.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' },
            { term: 'The line that makes the speech', meaning: 'The one line the audience carries out of the room.', example: 'The line that makes the speech may not be the one in your notes.', source: 'Martin Luther King Jr., March on Washington, 28 August 1963' }
          ],
          practice: { task: 'Speak for 60 seconds on a belief you hold — then repeat your key line once, with a small change.', tips: ['Listen to the room: the line that matters may not be the one in your notes.', 'Repeat your key line — the repeat is what the audience remembers.', 'Make the abstract concrete: one image, like four little children, carries the whole idea.'] },
          takeaway: 'Read the room and trust your material — the line that makes the speech may not be the one in your notes.'
        },
        {
          id: 'c1-story-obama', title: 'Barack Obama: The Unknown Senator',
          intro: 'How one clear idea, carried by a personal story, made a senator a national figure overnight.',
          story: {
            title: 'The unknown senator',
            text: 'On 27 July 2004, a 42-year-old Illinois state senator almost nobody outside his state had heard of walked onto the stage at the Democratic National Convention in Boston to give the keynote address. Barack Obama opened by admitting the obvious: “Tonight is a particular honor for me because — let’s face it — my presence on this stage is pretty unlikely.” His father, he said, had been a foreign student from a small village in Kenya who herded goats and went to school in a tin-roof shack. He told his own family’s story, then widened it into a single idea: that there was no liberal America and no conservative America, only the United States of America — and that the choice was between “a politics of cynicism or a politics of hope.” He closed with the phrase that would become the title of his book: “The audacity of hope!” The speech made him a national figure overnight; four years later he was elected president.',
            reference: 'Barack Obama, Keynote Address, Democratic National Convention, Boston, 27 July 2004 — transcript on ThoughtCo, p2004.org and BlackPast.org.'
          },
          items: [
            { term: 'The audacity of hope', meaning: 'Bold hope in the face of difficulty and uncertainty.', example: 'Hope in the face of difficulty. Hope in the face of uncertainty. The audacity of hope!', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'There is no liberal America and no conservative America', meaning: 'One country, not two tribes.', example: 'There is no liberal America and no conservative America — there is the United States of America.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'A tin-roof shack', meaning: 'A poor, simple home — the image Obama used for his father’s school.', example: 'His father went to school in a tin-roof shack in a small village in Kenya.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'Say what only you can say', meaning: 'Speak from your own experience, not from a script.', example: 'Say what only you can say, then say it plainly.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'One clear idea', meaning: 'A talk built on a single idea, carried by your own story.', example: 'One clear idea, carried by your own story, can do more than an hour of arguments.', source: 'Barack Obama, DNC keynote, 27 July 2004' },
            { term: 'A national figure overnight', meaning: 'Suddenly famous across the whole country.', example: 'The speech made him a national figure overnight.', source: 'Barack Obama, DNC keynote, 27 July 2004' }
          ],
          practice: { task: 'Speak for 60 seconds: tell your own family’s story, then widen it into one clear idea.', tips: ['Admit the obvious about yourself first — honesty builds trust fast.', 'Ask the room a real question: “Do we participate in a politics of cynicism or do we participate in a politics of hope?”', 'End on a phrase that names your whole idea in three words.'] },
          takeaway: 'One clear idea, carried by your own story, can do more than an hour of arguments.'
        },
        {
          id: 'c1-story-larsen', title: 'Anika Larsen: The Night the Words Vanished',
          intro: 'How a Broadway actress forgot her lyrics mid-show — and recovered in front of a full house.',
          story: {
            title: 'The night the words vanished',
            text: 'In 2014, Broadway actress Anika Larsen was performing in “Beautiful: The Carole King Musical”, playing songwriter Cynthia Weil. In one scene her character demonstrates a new song, “Happy Days Are Here Again”. A few weeks into the run, in the middle of the show, Larsen forgot the lyrics completely. The orchestra was playing, the audience was watching, and she had no idea what came next. So she stopped the orchestra. “Let’s start this whole thing again!” she said — and because her character was a songwriter trying out new material, the audience could believe she had simply decided to give the song another go. She still didn’t know if the words would come back. She started anyway — and they did. But what surprised her came next: she was sure the audience had noticed and was now nervously waiting for her next mistake. A minute later she delivered her next funny line and the audience burst out laughing. If they had been worried for her, she reasoned, they wouldn’t have been relaxed enough to laugh. Psychologists call this the spotlight effect: a 2000 Cornell study found we hugely overestimate how much others notice us.',
            reference: 'Dane McFarlane, “What to Do When You Forget Your Words During a Presentation” (danemcfarlane.com) — the Anika Larsen story and the Cornell spotlight-effect study.'
          },
          items: [
            { term: 'The words vanished', meaning: 'Forgetting your lines completely, mid-performance.', example: 'In the middle of the show, Larsen forgot the lyrics completely — the words vanished.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' },
            { term: 'Let’s start this whole thing again!', meaning: 'Restart cleanly instead of apologising for a mistake.', example: '“Let’s start this whole thing again!” she said — and the audience believed her.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' },
            { term: 'The spotlight effect', meaning: 'We hugely overestimate how much others notice us.', example: 'Psychologists call this the spotlight effect: we overestimate how much others notice us.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' },
            { term: 'The audience notices far less than you fear', meaning: 'A slip is far less visible to the room than it feels to you.', example: 'The audience notices far less than you fear — recover, and the room moves on.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' },
            { term: 'She started anyway', meaning: 'Begin even before you feel ready.', example: 'She still didn’t know if the words would come back. She started anyway — and they did.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' },
            { term: 'The room moves on with you', meaning: 'Recover, and the audience follows you forward.', example: 'Recover, carry on, and the room moves on with you.', source: 'Dane McFarlane — Anika Larsen, Broadway 2014' }
          ],
          practice: { task: 'Speak for 60 seconds: lose your place on purpose, then recover with one clean line and carry on.', tips: ['Restart cleanly: “Let’s start this whole thing again!” beats a minute of apology.', 'Remember the spotlight effect: the audience notices far less than you fear.', 'If they laugh at your next line, they were never worried for you — they were with you.'] },
          takeaway: 'The audience notices far less than you fear — recover, carry on, and the room moves on with you.'
        },
        {
          id: 'c1-story-cuddy', title: 'Amy Cuddy: Becoming the Speaker',
          intro: 'How a psychologist who felt like an impostor did the talk until she became the speaker.',
          story: {
            title: 'Becoming the speaker',
            text: 'In 2012, social psychologist Amy Cuddy stood on the TEDGlobal stage in Edinburgh and told the audience something she had never told a room before. At 19 she had been in a serious car accident. Her IQ dropped two standard deviations, she was told she might not finish college, and for years she felt like an impostor — certain that at any moment someone would find her out. At Princeton, her adviser Susan Fiske gave her advice that sounded like a trick: fake it. “You’re going to fake it,” Fiske told her. “You’re going to do every talk that you ever get asked to do. You’re just going to do it and do it and do it, even if you’re terrified and just paralyzed and having an out-of-body experience, until you have this moment where you say: Oh my gosh, I’m doing it. Like, I have become this. I am actually doing this.” Cuddy did exactly that, talk after talk, until the feeling caught up with the performance. Her talk, “Your body language may shape who you are”, has been watched tens of millions of times.',
            reference: 'Amy Cuddy, “Your body language may shape who you are”, TEDGlobal 2012 — transcript via Scribd (TED transcript) and HRZone summary; the impostor story and Fiske’s advice are from the talk itself.'
          },
          items: [
            { term: 'Your body language may shape who you are', meaning: 'How you carry yourself changes how you feel and act.', example: 'Your body language may shape who you are — that was the title of her talk.', source: 'Amy Cuddy, TEDGlobal 2012' },
            { term: 'Felt like an impostor', meaning: 'Feeling like a fraud who will be found out at any moment.', example: 'For years she felt like an impostor — certain someone would find her out.', source: 'Amy Cuddy, TEDGlobal 2012' },
            { term: 'Take up space', meaning: 'Stand expansively, stretching out, instead of shrinking.', example: 'Stand tall, stretch out, take up space — two minutes before a talk.', source: 'Amy Cuddy, TEDGlobal 2012' },
            { term: 'Do it and do it and do it', meaning: 'Repeat until the feeling catches up with the performance.', example: 'You’re just going to do it and do it and do it, even if you’re terrified.', source: 'Amy Cuddy, TEDGlobal 2012' },
            { term: 'The feeling caught up with the performance', meaning: 'Confidence follows action, not the other way round.', example: 'She did the talks until the feeling caught up with the performance.', source: 'Amy Cuddy, TEDGlobal 2012' },
            { term: 'I am actually doing this', meaning: 'The moment you realise you have become the speaker.', example: 'Oh my gosh, I’m doing it. I am actually doing this.', source: 'Amy Cuddy, TEDGlobal 2012' }
          ],
          practice: { task: 'Speak for 60 seconds on a topic you care about — do it again, and again, until the feeling catches up.', tips: ['Take up space for two minutes before you speak — stand tall, stretch out.', 'Do the talk even if you’re terrified: confidence follows action, not the other way round.', 'Replace the negative loop with a true sentence: “I’m going to be fine. I am passionate about this topic.”'] },
          takeaway: 'Confidence is not a trait you wait for; it is a skill you rehearse — do the talk until you become the speaker.'
        },
        {
          id: 'c1-story-malala', title: 'Malala Yousafzai: The Girl Who Would Not Be Silenced',
          intro: 'How a 16-year-old turned her own story into a speech the world still quotes.',
          story: {
            title: 'The girl who would not be silenced',
            text: 'On 9 October 2012, a 15-year-old schoolgirl in Pakistan’s Swat Valley was shot in the head on her school bus. The Taliban had targeted Malala Yousafzai for speaking up for girls’ right to go to school. They thought the bullets would silence her. They failed. Nine months later, on her 16th birthday, Malala stood at the United Nations in New York and gave her first public speech since the attack. She began simply, thanking the thousands who had prayed for her, and said plainly: “Malala Day is not my day. Today is the day of every woman, every boy and every girl who have raised their voice for their rights.” She told the room what she had learned in Swat: “The pen is mightier than the sword.” The extremists, she said, are afraid of books and pens — and afraid of women, because the power of the voice of women frightens them. Then she closed with the line the world still quotes: “One child, one teacher, one book and one pen can change the world. Education is the only solution. Education First.”',
            reference: 'Malala Yousafzai, Address to the United Nations Youth Assembly, New York, 12 July 2013 — transcript as published on American Rhetoric (americanrhetoric.com, authenticity certified from audio) and Rev (rev.com).'
          },
          items: [
            { term: 'One child, one teacher, one book and one pen can change the world', meaning: 'One small, clear action can change everything.', example: 'One child, one teacher, one book and one pen can change the world — so start with the classroom in front of you.', source: 'Malala Yousafzai, UN, 12 July 2013' },
            { term: 'The pen is mightier than the sword', meaning: 'Words and education beat violence.', example: 'The pen is mightier than the sword, and that is exactly why they fear the classroom.', source: 'Malala Yousafzai, UN, 12 July 2013' },
            { term: 'Raise your voice', meaning: 'Speak up publicly for what you believe.', example: 'She raised her voice for girls’ education, and the world heard her.', source: 'Malala Yousafzai, UN, 12 July 2013' },
            { term: 'Education is the only solution', meaning: 'Learning is the one answer that fixes the rest.', example: 'Education is the only solution, and that is where the money should go.', source: 'Malala Yousafzai, UN, 12 July 2013' },
            { term: 'Speak up for your rights', meaning: 'Say openly what you are owed.', example: 'If you do not speak up for your rights, nobody else will do it for you.', source: 'Malala Yousafzai, UN, 12 July 2013' },
            { term: 'Be the voice of the voiceless', meaning: 'Speak for people who cannot speak for themselves.', example: 'A good leader is the voice of the voiceless in the room.', source: 'Malala Yousafzai, UN, 12 July 2013' }
          ],
          practice: { task: 'Speak for 60 seconds: tell one thing from your own life, then close on one short line worth repeating.', tips: ['Open with your own story — it is your strongest evidence.', 'Keep it plain and personal: short sentences land harder than long arguments.', 'Close on one short line, then repeat it — the repeat is what the room carries out.'] },
          takeaway: 'Speak plainly and personally — your own story is your strongest evidence, and one short line, repeated at the end, lands harder than a long argument.'
        },
        {
          id: 'c1-story-brown', title: 'Brené Brown: The Power of Vulnerability',
          intro: 'How admitting what you feel builds trust faster than polished confidence.',
          story: {
            title: 'The researcher who hated vulnerability',
            text: 'In 2010, research professor Brené Brown walked onto a TEDx stage in Houston with a confession: she had spent her career studying human connection, and the research had led her somewhere she did not want to go. She had set out to measure connection. What she found, in thousands of interviews, was shame — “the fear of disconnection: is there something about me that, if other people know it or see it, that I won’t be worthy of connection?” Her instinct was to fight it. “I hate vulnerability,” she told the audience. “I thought, this is my chance to beat it back with my measuring stick... I’m going to outsmart it.” Her one-year study turned into six. And the people who lived with a strong sense of love and belonging had one thing in common: they believed they were worthy of it — and they let themselves be seen. Vulnerability, she concluded, “is the birthplace of joy, of creativity, of belonging, of love.” The talk became one of the most watched TED talks ever.',
            reference: 'Brené Brown, “The Power of Vulnerability”, TEDxHouston, June 2010 — transcript from the official TED captions, read via Rev (rev.com), getyoutubetext.com and Thinkers Archive (thinkersarchive.com).'
          },
          items: [
            { term: 'Connection is why we are here', meaning: 'Human beings are wired to belong.', example: 'Connection is why we are here, and it is what makes the work matter.', source: 'Brené Brown, TEDxHouston, June 2010' },
            { term: 'Shame is the fear of disconnection', meaning: 'Shame is the worry that a flaw makes you unworthy of belonging.', example: 'Shame is the fear of disconnection, and it keeps people quiet in meetings.', source: 'Brené Brown, TEDxHouston, June 2010' },
            { term: 'Allow yourself to be seen', meaning: 'Let people see the real you, flaws included.', example: 'Allow yourself to be seen, and the room will trust you more, not less.', source: 'Brené Brown, TEDxHouston, June 2010' },
            { term: 'Vulnerability is the birthplace of joy', meaning: 'Openness is where love, creativity and belonging start.', example: 'Vulnerability is the birthplace of joy, so don’t hide the part that makes you human.', source: 'Brené Brown, TEDxHouston, June 2010' },
            { term: 'You are enough', meaning: 'You are worthy of love and belonging as you are.', example: 'Before you present, remind yourself: you are enough, and your work is ready.', source: 'Brené Brown, TEDxHouston, June 2010' },
            { term: 'You cannot selectively numb emotion', meaning: 'You cannot switch off fear without switching off joy too.', example: 'You cannot selectively numb emotion — numb the fear and you numb the good stuff as well.', source: 'Brené Brown, TEDxHouston, June 2010' }
          ],
          practice: { task: 'Speak for 60 seconds: admit one thing you don’t know about your topic, then say what you do know.', tips: ['Say the honest thing first — “I don’t know yet” builds trust fast.', 'Let yourself be seen: one real detail beats a polished performance.', 'End by naming what you are sure of — the room follows confidence that is honest.'] },
          takeaway: 'Admit what you don’t know and what you feel — honesty about weakness builds trust faster than polished confidence.'
        },
        {
          id: 'c1-story-adichie', title: 'Chimamanda Ngozi Adichie: The Happy Feminist',
          intro: 'How small personal stories carried a big idea from a small London stage.',
          story: {
            title: 'The happy feminist',
            text: 'In December 2012, Nigerian novelist Chimamanda Ngozi Adichie stood on a small TEDx stage in London and opened with a story about her childhood friend Okoloma — the first person ever to call her a feminist. “It was not a compliment,” she said. At 14, arguing with him, she had brushed the word aside and looked it up in the dictionary. Years later, a well-meaning journalist advised her never to call herself a feminist, because feminists were “women who are unhappy because they cannot find husbands.” So she called herself a “happy feminist.” Then she told story after story from her own life — a school test, a parking attendant, a marriage proposal — to show how gender rules limit everyone. “The problem with gender,” she said, “is that it prescribes how we should be rather than recognizing how we are.” She closed with her own definition: a feminist is a man or a woman who says there is a problem with gender as it is today, and we must do better.',
            reference: 'Chimamanda Ngozi Adichie, “We Should All Be Feminists”, TEDxEuston, London, December 2012 — transcript from the official TEDx captions, read via Rev (rev.com) and getyoutubetext.com; essay version published 2014.'
          },
          items: [
            { term: 'Happy feminist', meaning: 'A feminist who refuses the stereotype of the angry, unhappy woman.', example: 'She calls herself a happy feminist, and the label stops the argument before it starts.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' },
            { term: 'Culture does not make people, people make culture', meaning: 'Traditions are made by us, so we can remake them.', example: 'Culture does not make people, people make culture — so change the culture.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' },
            { term: 'The problem with gender is that it prescribes how we should be', meaning: 'Gender rules tell people who to be instead of seeing who they are.', example: 'The problem with gender is that it prescribes how we should be, and it holds everyone back.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' },
            { term: 'We teach girls to aspire to marriage', meaning: 'Girls are raised to aim for marriage while boys are raised to aim for careers.', example: 'We teach girls to aspire to marriage, and we teach boys to aspire to success — and then we wonder why the gap stays.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' },
            { term: 'A feminist is a man or a woman who says', meaning: 'Feminism is a position anyone can take, not a women’s club.', example: 'A feminist is a man or a woman who says the system is unfair and we must fix it.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' },
            { term: 'Gender is not an easy conversation', meaning: 'Talking about gender meets instant resistance from everyone.', example: 'Gender is not an easy conversation, so start it with a story, not a slogan.', source: 'Chimamanda Ngozi Adichie, TEDxEuston, December 2012' }
          ],
          practice: { task: 'Speak for 60 seconds: tell one small story from your life, then say the big idea it carries.', tips: ['Start with the story, not the argument — the story is what they remember.', 'Use one concrete detail — a test, a parking attendant, a proposal — to carry the idea.', 'Close with your own definition in one sentence.'] },
          takeaway: 'Use small personal stories to carry a big idea — the audience remembers the story long after the argument fades.'
        },
        {
          id: 'c1-story-mandela', title: 'Nelson Mandela: The Humble Servant',
          intro: 'How the quietest opening in the room commanded the biggest crowd.',
          story: {
            title: 'The humble servant',
            text: 'On 11 February 1990, after more than 27 years in prison, Nelson Mandela walked through the gates of Victor Verster Prison a free man. Hours later he stood before a huge crowd at Cape Town City Hall, the whole world watching live, to give his first speech in freedom. He did not open with anger or triumph. “Friends, comrades and fellow South Africans,” he said. “I greet you all in the name of peace, democracy and freedom for all. I stand here before you not as a prophet but as a humble servant of you, the people.” Then he did something remarkable: he gave the credit away. “Your tireless and heroic sacrifices have made it possible for me to be here today. I therefore place the remaining years of my life in your hands.” He warned that the struggle was not over — “We have waited too long for our freedom” — and closed by quoting his own words from his 1964 trial: “It is an ideal for which I am prepared to die.” Four years later he was president.',
            reference: 'Nelson Mandela, Rally Address Following Release from Victor Verster Prison, Cape Town, 11 February 1990 — full text on un.org (United Nations) and American Rhetoric (americanrhetoric.com, authenticity certified from audio).'
          },
          items: [
            { term: 'Our march to freedom is irreversible', meaning: 'The move toward freedom cannot be stopped or turned back.', example: 'Our march to freedom is irreversible, and no setback changes that.', source: 'Nelson Mandela, Cape Town, 11 February 1990' },
            { term: 'We must not allow fear to stand in our way', meaning: 'Do not let fear block the work.', example: 'We must not allow fear to stand in our way when the decision is already clear.', source: 'Nelson Mandela, Cape Town, 11 February 1990' },
            { term: 'Not as a prophet but as a humble servant', meaning: 'Lead by serving people, not by claiming to know the future.', example: 'I stand here not as a prophet but as a humble servant of this team.', source: 'Nelson Mandela, Cape Town, 11 February 1990' },
            { term: 'We have waited too long for our freedom', meaning: 'The time for delay is over.', example: 'We have waited too long for our freedom to accept one more delay.', source: 'Nelson Mandela, Cape Town, 11 February 1990' },
            { term: 'An ideal for which I am prepared to die', meaning: 'A principle worth everything.', example: 'It is an ideal for which I am prepared to die, and I will not trade it for comfort.', source: 'Nelson Mandela, Cape Town, 11 February 1990' },
            { term: 'Place the remaining years of my life in your hands', meaning: 'Trust people completely with your future.', example: 'I place the remaining years of my life in your hands — now let us build this together.', source: 'Nelson Mandela, Cape Town, 11 February 1990' }
          ],
          practice: { task: 'Speak for 60 seconds: open quietly, give the credit to others, then close on a line you have lived by.', tips: ['Open quietly — a humble opening can command the biggest crowd.', 'Give the credit away: “your sacrifices made this possible” is stronger than boasting.', 'Close on a line you have already lived by, not one you made up for the moment.'] },
          takeaway: 'Humility is authority — the quietest opening in the room can command the biggest crowd, and end with a line you have already lived by.'
        },
        {
          id: 'c1-story-oprah', title: 'Oprah Winfrey: Speaking Your Truth',
          intro: 'How one personal story stood for many people — and changed the room.',
          story: {
            title: 'Speaking your truth',
            text: 'On 7 January 2018, Oprah Winfrey became the first black woman to receive the Cecil B. DeMille Award at the Golden Globes. Her nine-minute acceptance speech began in 1964, when she was a little girl on the linoleum floor in Milwaukee, watching Anne Bancroft open the envelope and say five words that made history: “The winner is Sidney Poitier.” “I’d never seen a black man being celebrated like that,” she said. Then she turned to the present. The press, she said, is under siege — but “speaking your truth is the most powerful tool we all have.” And she told the room about Recy Taylor, a young wife and mother abducted and raped by six white men in Alabama in 1944, whose case a young Rosa Parks investigated for the NAACP. Taylor had died ten days earlier, just short of her 98th birthday, without ever seeing justice. “For too long, women have not been heard or believed if they dare speak the truth to the power of those men,” Oprah said. “But their time is up.” She closed with hope: “a new day is on the horizon.”',
            reference: 'Oprah Winfrey, Cecil B. DeMille Award acceptance speech, 75th Golden Globe Awards, Beverly Hills, 7 January 2018 — full transcript read on Scroll.in (scroll.in, published 8 January 2018); also Hindustan Times and Essence.'
          },
          items: [
            { term: 'Speaking your truth is the most powerful tool we all have', meaning: 'Honest speech beats polish and power.', example: 'Speaking your truth is the most powerful tool we all have, so use it before the moment passes.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' },
            { term: 'Their time is up', meaning: 'The powerful who abused their position are finished.', example: 'Their time is up, and the room knew it the moment she said it.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' },
            { term: 'A new day is on the horizon', meaning: 'A better future is close and visible.', example: 'A new day is on the horizon, and this team is going to build it.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' },
            { term: 'We became the story', meaning: 'The people in the room are themselves the news.', example: 'We became the story that night, and the world was watching.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' },
            { term: 'The press is under siege', meaning: 'Journalists are under attack.', example: 'The press is under siege, and that is exactly why it matters.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' },
            { term: 'Every woman who chooses to say “me too”', meaning: 'Each person who speaks up adds to a movement.', example: 'It is here with every woman who chooses to say “me too” — and every man who chooses to listen.', source: 'Oprah Winfrey, Golden Globes, 7 January 2018' }
          ],
          practice: { task: 'Speak for 60 seconds: tell your own story, then widen it until it stands for the whole room.', tips: ['Start with one personal memory — a floor, a face, a moment.', 'Connect it to a bigger story: your moment stands for many people.', 'Close with hope in one line — “a new day is on the horizon.”'] },
          takeaway: 'Connect your personal story to a bigger story — when your moment stands for many people, the room listens differently.'
        }
      ]
    },
    {
      id: 'c1-interview', title: 'Module 9 — Interview Speaking', subtitle: 'Job interviews, start to finish',
      lessons: [
        {
          id: 'c1-int-opening-small-talk', title: 'Opening & Small Talk',
          intro: 'The first minute sets the tone — greet warmly, settle in, and show you are glad to be there.',
          items: [
            { term: 'Thank you for having me.', meaning: 'A warm way to thank the interviewer for the invitation.', example: 'Thank you for having me — I’m really pleased to be here.' },
            { term: 'It’s a pleasure to meet you.', meaning: 'A polite greeting when you first meet.', example: 'It’s a pleasure to meet you, Ms Rao.' },
            { term: 'I found the place easily, thank you.', meaning: 'Answering “did you find us all right?” calmly.', example: 'I found the place easily, thank you — the directions were clear.' },
            { term: 'I’ve been looking forward to this.', meaning: 'Showing genuine enthusiasm, not nerves.', example: 'I’ve been looking forward to this all week.' },
            { term: 'How has your day been so far?', meaning: 'Returning small talk politely instead of only answering.', example: 'I’m well, thank you. How has your day been so far?' },
            { term: 'Shall we get started?', meaning: 'A friendly signal that you are ready — best when they invite it.', example: 'I’m ready whenever you are. Shall we get started?' }
          ],
          dialogue: { title: 'The first minute of the interview', scene: 'Nikhil arrives for an interview with Ms Rao.',
            lines: [
              { who: 'Ms Rao', text: 'Nikhil? Come in, please. Did you find the place all right?' },
              { who: 'Nikhil', text: 'I found the place easily, thank you. It’s a pleasure to meet you.' },
              { who: 'Ms Rao', text: 'Likewise. How has your morning been?' },
              { who: 'Nikhil', text: 'Good, thank you. How has your day been so far?' },
              { who: 'Ms Rao', text: 'Busy, but good. Are you ready to begin?' },
              { who: 'Nikhil', text: 'I’ve been looking forward to this. Shall we get started?' },
              { who: 'Ms Rao', text: 'Let’s. First, tell me a little about yourself.' }
            ] },
          practice: { task: 'Speak for 60 seconds: walk into an interview — greet the interviewer, answer two small-talk questions, and show you are ready.', tips: ['Thank them once, warmly — then stop apologising or thanking.', 'Return one small-talk question instead of only answering.', 'Smile while you speak; they can hear it in your voice.'] },
          takeaway: 'The first minute is not a test of skill — it is a test of ease, so be warm, brief, and glad to be there.'
        },
        {
          id: 'c1-int-tell-me-about-yourself', title: '“Tell Me About Yourself”',
          intro: 'Answer with present, past, future — who you are now, how you got here, and why this role.',
          items: [
            { term: 'I’m currently working as …', meaning: 'Opening with your present role.', example: 'I’m currently working as a support engineer at a payments company.' },
            { term: 'Over the past five years, I’ve …', meaning: 'Summarising your recent experience in one line.', example: 'Over the past five years, I’ve moved from support into automation.' },
            { term: 'What I enjoy most is …', meaning: 'Showing what drives you, not just what you do.', example: 'What I enjoy most is turning a messy process into a simple one.' },
            { term: 'That’s what drew me to this role.', meaning: 'Linking your story to this job.', example: 'Your team builds exactly that kind of tool — that’s what drew me to this role.' },
            { term: 'In short, …', meaning: 'Closing your introduction with a summary.', example: 'In short, I fix systems, automate the boring parts, and explain both clearly.' },
            { term: 'I’d be happy to go into more detail on any of that.', meaning: 'Handing the conversation back politely.', example: 'I’d be happy to go into more detail on any of that.' }
          ],
          dialogue: { title: 'A ninety-second introduction', scene: 'Ms Rao opens with the classic question; Nikhil answers in present, past, future.',
            lines: [
              { who: 'Ms Rao', text: 'So — tell me about yourself.' },
              { who: 'Nikhil', text: 'I’m currently working as a support engineer at a payments company.' },
              { who: 'Ms Rao', text: 'And before that?' },
              { who: 'Nikhil', text: 'Over the past five years, I’ve moved from front-line support into automation. What I enjoy most is turning a messy process into a simple one.' },
              { who: 'Ms Rao', text: 'Why us, then?' },
              { who: 'Nikhil', text: 'Your team builds exactly that kind of tool — that’s what drew me to this role. In short, I fix systems and explain them clearly.' },
              { who: 'Ms Rao', text: 'Good. Let’s dig into the automation work.' }
            ] },
          practice: { task: 'Speak for 90 seconds: answer “Tell me about yourself” in present, past, future — then stop.', tips: ['Keep it under ninety seconds; longer is not stronger.', 'End on why this role, not on your whole life story.', 'Practise out loud until the first sentence is automatic.'] },
          takeaway: 'Present, past, future — ninety seconds, ending on why this job, beats a ten-minute life story.'
        },
        {
          id: 'c1-int-describing-experience', title: 'Describing Your Experience',
          intro: 'Describe what you actually did — your role, your scope, and the tools — without inflating or shrinking it.',
          items: [
            { term: 'In my current role, I’m responsible for …', meaning: 'Stating your actual responsibility.', example: 'In my current role, I’m responsible for the onboarding flow for new merchants.' },
            { term: 'I work closely with …', meaning: 'Showing who you collaborate with.', example: 'I work closely with design and the risk team.' },
            { term: 'Day to day, that means …', meaning: 'Making a job title concrete.', example: 'Day to day, that means reviewing failures, fixing the top causes, and reporting back weekly.' },
            { term: 'I led a small team of …', meaning: 'Claiming leadership precisely, with its size.', example: 'I led a small team of three during the migration.' },
            { term: 'I was involved in …, though I didn’t own it.', meaning: 'Being honest about your share of the work.', example: 'I was involved in the redesign, though I didn’t own it.' },
            { term: 'That experience taught me …', meaning: 'Turning a job into a lesson.', example: 'That experience taught me to check the data before trusting my first guess.' }
          ],
          dialogue: { title: 'Walking through the current role', scene: 'Ms Rao asks what Nikhil actually does day to day.',
            lines: [
              { who: 'Ms Rao', text: 'What does your current role involve?' },
              { who: 'Nikhil', text: 'In my current role, I’m responsible for the onboarding flow for new merchants.' },
              { who: 'Ms Rao', text: 'Day to day, what does that look like?' },
              { who: 'Nikhil', text: 'Day to day, that means reviewing failed sign-ups, fixing the top causes, and reporting back weekly. I work closely with design and the risk team.' },
              { who: 'Ms Rao', text: 'Have you led anyone?' },
              { who: 'Nikhil', text: 'I led a small team of three during our migration last year. I was also involved in the redesign, though I didn’t own it.' },
              { who: 'Ms Rao', text: 'That experience taught you what?' },
              { who: 'Nikhil', text: 'To check the data before trusting my first guess.' }
            ] },
          practice: { task: 'Speak for 60 seconds: describe your current or most recent role — responsibility, day to day, and one thing it taught you.', tips: ['Use “I” for your work and “we” for the team’s — interviewers listen for both.', 'Say the size of what you owned: team, budget, or users.', 'Never claim a title you did not hold; precision builds trust.'] },
          takeaway: 'Say exactly what you owned, how big it was, and what it taught you — precision is more impressive than inflation.'
        },
        {
          id: 'c1-int-achievements-numbers', title: 'Achievements with Numbers',
          intro: 'An achievement without a number is a claim; with a number, it is evidence.',
          items: [
            { term: 'We cut … from X to Y.', meaning: 'Showing a before-and-after improvement.', example: 'We cut onboarding time from nine days to three.' },
            { term: 'That translated into …', meaning: 'Turning a technical win into a business result.', example: 'That translated into roughly two hundred extra merchants a month.' },
            { term: 'I’m particularly proud of …', meaning: 'Flagging your best result.', example: 'I’m particularly proud of the support backlog — we cleared it in six weeks.' },
            { term: 'Against a target of …, we delivered …', meaning: 'Comparing your result with the goal.', example: 'Against a target of 90% on-time delivery, we delivered 97%.' },
            { term: 'Roughly speaking, that saved …', meaning: 'Rounding a saving honestly.', example: 'Roughly speaking, that saved the team ten hours a week.' },
            { term: 'The result was …', meaning: 'Landing the outcome in one short sentence.', example: 'The result was simple: complaints fell by half in one quarter.' }
          ],
          dialogue: { title: 'Putting numbers on the work', scene: 'Ms Rao pushes Nikhil for measurable results.',
            lines: [
              { who: 'Ms Rao', text: 'What result are you most proud of?' },
              { who: 'Nikhil', text: 'I’m particularly proud of the onboarding work. We cut sign-up time from nine days to three.' },
              { who: 'Ms Rao', text: 'What did that mean for the business?' },
              { who: 'Nikhil', text: 'That translated into roughly two hundred extra merchants a month.' },
              { who: 'Ms Rao', text: 'And against your target?' },
              { who: 'Nikhil', text: 'Against a target of 90% on-time delivery, we delivered 97%. Roughly speaking, the automation also saved the team ten hours a week.' },
              { who: 'Ms Rao', text: 'The result, in one line?' },
              { who: 'Nikhil', text: 'The result was simple: more merchants, live faster, with a smaller team.' }
            ] },
          practice: { task: 'Speak for 60 seconds: give three achievements, each with a before, an after, and what it meant.', tips: ['Prepare five numbers before any interview — results you can say without hesitating.', 'Round honestly: “roughly” protects you and still convinces.', 'Always add what the number meant for the business.'] },
          takeaway: 'Before, after, and what it meant — that is an achievement; anything less is just a claim.'
        },
        {
          id: 'c1-int-strengths-weaknesses', title: 'Strengths & Weaknesses',
          intro: 'Name a real strength with proof, and a real weakness with the fix you are already working on.',
          items: [
            { term: 'One of my strengths is …', meaning: 'Naming a strength directly.', example: 'One of my strengths is staying calm when a system breaks at midnight.' },
            { term: 'For example, …', meaning: 'Proving the strength with a moment.', example: 'For example, during last year’s outage I ran the updates while the team fixed the fault.' },
            { term: 'People I work with would say …', meaning: 'Borrowing other people’s view of you.', example: 'People I work with would say I explain things clearly under pressure.' },
            { term: 'An area I’m working on is …', meaning: 'Naming a weakness without drama.', example: 'An area I’m working on is saying no — I used to take on too much.' },
            { term: 'To address that, I’ve started …', meaning: 'Showing the fix already in progress.', example: 'To address that, I’ve started confirming priorities with my manager every Monday.' },
            { term: 'It’s improved a lot, though I still watch it.', meaning: 'Being honest that the work continues.', example: 'It’s improved a lot, though I still watch it when deadlines pile up.' }
          ],
          dialogue: { title: 'The strengths and weaknesses question', scene: 'Ms Rao asks the classic pair; Nikhil answers with proof and a fix.',
            lines: [
              { who: 'Ms Rao', text: 'What would you say is your biggest strength?' },
              { who: 'Nikhil', text: 'One of my strengths is staying calm when things break. For example, during last year’s outage I ran the client updates while the team fixed the fault.' },
              { who: 'Ms Rao', text: 'And a weakness?' },
              { who: 'Nikhil', text: 'An area I’m working on is saying no — I used to take on too much and then rush the last piece.' },
              { who: 'Ms Rao', text: 'What have you done about it?' },
              { who: 'Nikhil', text: 'To address that, I’ve started confirming priorities with my manager every Monday. It’s improved a lot, though I still watch it.' },
              { who: 'Ms Rao', text: 'That’s a fair, honest answer.' }
            ] },
          practice: { task: 'Speak for 60 seconds: one strength with an example, then one weakness with the fix you have started.', tips: ['Never offer a disguised strength like “I’m a perfectionist” — they have heard it.', 'Pick a weakness that is real but not central to this job.', 'Spend more time on the fix than on the weakness.'] },
          takeaway: 'A strength needs proof and a weakness needs a fix — give both, briefly and honestly.'
        },
        {
          id: 'c1-int-star-answers', title: 'Behavioural Answers with STAR',
          intro: '“Tell me about a time when…” — answer with Situation, Task, Action, Result, in that order.',
          items: [
            { term: 'The situation was …', meaning: 'Setting the scene in one or two sentences.', example: 'The situation was simple: our biggest client was about to leave.' },
            { term: 'My task was to …', meaning: 'Saying what was yours to do.', example: 'My task was to find out why, and fix it within a month.' },
            { term: 'So what I did was …', meaning: 'Moving to your actions — the heart of the answer.', example: 'So what I did was sit with their team for a week and watch where they got stuck.' },
            { term: 'As a result, …', meaning: 'Landing the outcome.', example: 'As a result, they renewed for two years and doubled their volume.' },
            { term: 'Looking back, I learned …', meaning: 'Adding the lesson — interviewers love this.', example: 'Looking back, I learned that users rarely report the real problem first.' },
            { term: 'I’d handle it the same way today, except …', meaning: 'Showing growth since the event.', example: 'I’d handle it the same way today, except I’d involve support a week earlier.' }
          ],
          dialogue: { title: 'A STAR answer in action', scene: 'Ms Rao asks about a difficult client; Nikhil structures the story.',
            lines: [
              { who: 'Ms Rao', text: 'Tell me about a time you dealt with a difficult client.' },
              { who: 'Nikhil', text: 'The situation was simple: our biggest client was about to leave over slow reports.' },
              { who: 'Ms Rao', text: 'What was your part in it?' },
              { who: 'Nikhil', text: 'My task was to find the real cause and fix it within a month. So what I did was sit with their team for a week and watch where they got stuck.' },
              { who: 'Ms Rao', text: 'And then?' },
              { who: 'Nikhil', text: 'The reports were fine — the login was the problem. We fixed that first. As a result, they renewed for two years.' },
              { who: 'Ms Rao', text: 'What did you take from it?' },
              { who: 'Nikhil', text: 'Looking back, I learned users rarely report the real problem first.' }
            ] },
          practice: { task: 'Speak for 90 seconds: answer “Tell me about a time you solved a hard problem” using Situation, Task, Action, Result.', tips: ['Keep the situation to two sentences — the action is the answer.', 'Say “I” in the action part, even if a team helped.', 'Prepare four STAR stories before an interview; most questions fit one of them.'] },
          takeaway: 'Situation, Task, Action, Result — short scene, your actions, clear outcome, one lesson.'
        },
        {
          id: 'c1-int-explaining-technical', title: 'Explaining Technical Topics Simply',
          intro: 'Interviewers test whether you can make hard things clear — to a client, a manager, or a new joiner.',
          items: [
            { term: 'In simple terms, …', meaning: 'Promising a plain-English version.', example: 'In simple terms, the cache is a notebook of answers we keep close by.' },
            { term: 'Think of it like …', meaning: 'Using an everyday comparison.', example: 'Think of it like a queue at a bank — one line, served in order.' },
            { term: 'The key idea is …', meaning: 'Giving the one point that matters.', example: 'The key idea is: we check once, remember it, and reuse it.' },
            { term: 'A quick example: …', meaning: 'Making the idea concrete.', example: 'A quick example: the second time you open the app, it loads instantly.' },
            { term: 'Does that make sense so far?', meaning: 'Checking understanding without talking down.', example: 'Does that make sense so far? I can go deeper if useful.' },
            { term: 'If you’d like, I can go into the technical detail.', meaning: 'Offering depth instead of forcing it.', example: 'If you’d like, I can go into the technical detail — the trade-off is memory versus speed.' }
          ],
          dialogue: { title: 'Explaining a cache to a non-engineer', scene: 'Ms Rao, from a business background, asks Nikhil to explain his automation work simply.',
            lines: [
              { who: 'Ms Rao', text: 'Pretend I’m a client. What does your automation actually do?' },
              { who: 'Nikhil', text: 'In simple terms, it remembers answers so the system doesn’t work them out again every time.' },
              { who: 'Ms Rao', text: 'Give me a picture.' },
              { who: 'Nikhil', text: 'Think of it like a notebook on your desk. The key idea is: check once, write it down, reuse it.' },
              { who: 'Ms Rao', text: 'And the benefit?' },
              { who: 'Nikhil', text: 'A quick example: the second time a merchant opens their dashboard, it loads instantly. Does that make sense so far?' },
              { who: 'Ms Rao', text: 'It does. If I wanted the detail?' },
              { who: 'Nikhil', text: 'If you’d like, I can go into the technical detail — the trade-off is memory versus speed.' }
            ] },
          practice: { task: 'Speak for 60 seconds: explain one technical idea from your work to a smart twelve-year-old, with one comparison and one example.', tips: ['Ban jargon for the first minute; earn the right to use it later.', 'One comparison beats three definitions.', 'Check understanding once — “does that make sense so far?”'] },
          takeaway: 'Simple first, detail on request — clarity is a skill interviewers are actively testing.'
        },
        {
          id: 'c1-int-asking-questions', title: 'Asking Smart Questions',
          intro: 'Your questions show how you think — ask about the work, the team, and how success is measured.',
          items: [
            { term: 'What would success look like in the first ninety days?', meaning: 'Asking how you will be judged early on.', example: 'What would success look like in the first ninety days?' },
            { term: 'What’s the biggest challenge facing the team right now?', meaning: 'Showing you want the real picture.', example: 'What’s the biggest challenge facing the team right now?' },
            { term: 'How is the team structured?', meaning: 'Asking who you would work with.', example: 'How is the team structured — who would I work with day to day?' },
            { term: 'Why is this role open?', meaning: 'A direct question that reveals a lot.', example: 'Could I ask — why is this role open? Is it growth, or a replacement?' },
            { term: 'What do people who thrive here have in common?', meaning: 'Asking about culture through evidence.', example: 'What do people who thrive here have in common?' },
            { term: 'What are the next steps in the process?', meaning: 'Closing the interview professionally.', example: 'What are the next steps in the process, and when should I expect to hear?' }
          ],
          dialogue: { title: 'Turning the interview around', scene: 'Ms Rao invites Nikhil’s questions near the end.',
            lines: [
              { who: 'Ms Rao', text: 'We have a few minutes — what questions do you have for me?' },
              { who: 'Nikhil', text: 'What would success look like in the first ninety days?' },
              { who: 'Ms Rao', text: 'Owning the onboarding flow end to end. What else?' },
              { who: 'Nikhil', text: 'What’s the biggest challenge facing the team right now?' },
              { who: 'Ms Rao', text: 'Honestly, hiring fast enough. Good question.' },
              { who: 'Nikhil', text: 'How is the team structured — who would I work with day to day? And could I ask why this role is open?' },
              { who: 'Ms Rao', text: 'Growth — we doubled this year. Anything else?' },
              { who: 'Nikhil', text: 'Just one: what are the next steps in the process?' }
            ] },
          practice: { task: 'Speak for 60 seconds: ask four questions you would put to an interviewer, in the order you would ask them.', tips: ['Prepare five questions; some will be answered along the way.', 'Ask about the work before pay, leave, or remote days.', 'Never say “no questions” — it reads as no interest.'] },
          takeaway: 'Your questions are part of the interview — ask about success, challenges, and the team, not only the package.'
        },
        {
          id: 'c1-int-salary-negotiation', title: 'Salary & Negotiation Phrases',
          intro: 'Talk about money calmly and late — know your range, give reasons, and never accept on the spot.',
          items: [
            { term: 'Based on my research, the range for this role is …', meaning: 'Anchoring with evidence, not a demand.', example: 'Based on my research, the range for this role is twelve to fifteen lakh.' },
            { term: 'I’m looking for something in the region of …', meaning: 'Giving a range instead of one fixed number.', example: 'I’m looking for something in the region of thirteen to fifteen, depending on the full package.' },
            { term: 'Could you share the budgeted range for the role?', meaning: 'Asking them to name a number first.', example: 'Could you share the budgeted range for the role?' },
            { term: 'That’s a little below what I was hoping for.', meaning: 'Pushing back without rejecting.', example: 'That’s a little below what I was hoping for — is there flexibility?' },
            { term: 'Is there room to move on …?', meaning: 'Negotiating one part of the package.', example: 'Is there room to move on the joining bonus, or on a review at six months?' },
            { term: 'I’d like a day to consider the full offer.', meaning: 'Buying time instead of answering under pressure.', example: 'Thank you — I’d like a day to consider the full offer before I reply.' }
          ],
          dialogue: { title: 'The salary conversation', scene: 'Ms Rao raises compensation; Nikhil stays calm and specific.',
            lines: [
              { who: 'Ms Rao', text: 'What are your salary expectations?' },
              { who: 'Nikhil', text: 'Could you share the budgeted range for the role first?' },
              { who: 'Ms Rao', text: 'We had eleven to thirteen in mind.' },
              { who: 'Nikhil', text: 'Based on my research, the range for this role is twelve to fifteen. I’m looking for something in the region of thirteen to fifteen, depending on the full package.' },
              { who: 'Ms Rao', text: 'Thirteen might be possible with a six-month review.' },
              { who: 'Nikhil', text: 'That’s closer. Is there room to move on a joining bonus as well?' },
              { who: 'Ms Rao', text: 'I’ll check and send the full offer.' },
              { who: 'Nikhil', text: 'Thank you — I’d like a day to consider the full offer before I reply.' }
            ] },
          practice: { task: 'Speak for 60 seconds: a recruiter offers less than you hoped — respond calmly, give your range with a reason, and ask for time.', tips: ['Decide your walk-away number before the call, not during it.', 'Negotiate the package — bonus, review date, title — not only the salary.', 'Never accept or reject on the spot; always take a day.'] },
          takeaway: 'Range, reasons, and a day to think — calm specifics beat a single take-it-or-leave-it number.'
        },
        {
          id: 'c1-int-closing-follow-up', title: 'Closing, Follow-Up & Virtual Interviews',
          intro: 'Close by restating your fit, follow up within a day, and treat a video call like a room you control.',
          items: [
            { term: 'To sum up, I think I’d be a strong fit because …', meaning: 'Closing with your case in one sentence.', example: 'To sum up, I think I’d be a strong fit because I’ve already done this exact work at scale.' },
            { term: 'Is there anything else you’d like to ask me?', meaning: 'Inviting final concerns into the open.', example: 'Is there anything else you’d like to ask me — any concern I can address?' },
            { term: 'Thank you for your time today.', meaning: 'A clean, warm close.', example: 'Thank you for your time today — I enjoyed the conversation.' },
            { term: 'I wanted to follow up on …', meaning: 'Opening a polite follow-up message.', example: 'I wanted to follow up on our conversation yesterday and thank you again.' },
            { term: 'Can you hear me clearly?', meaning: 'Checking audio at the start of a video interview.', example: 'Can you hear me clearly? I’ll mute when I’m not speaking.' },
            { term: 'Let me share my screen.', meaning: 'Offering to show work on a video call.', example: 'Let me share my screen — this dashboard is the project I mentioned.' }
          ],
          dialogue: { title: 'Closing a video interview', scene: 'Nikhil closes a video call with Ms Rao and sets up the follow-up.',
            lines: [
              { who: 'Ms Rao', text: 'We’re nearly out of time.' },
              { who: 'Nikhil', text: 'To sum up, I think I’d be a strong fit because I’ve already done this exact work at scale.' },
              { who: 'Ms Rao', text: 'Anything else from your side?' },
              { who: 'Nikhil', text: 'Is there anything else you’d like to ask me — any concern I can address?' },
              { who: 'Ms Rao', text: 'Not today. We’ll decide by Friday.' },
              { who: 'Nikhil', text: 'Thank you for your time today. I’ll send a short note to follow up.' },
              { who: 'Ms Rao', text: 'Please do. Good to meet you, Nikhil.' }
            ] },
          practice: { task: 'Speak for 60 seconds: close an interview — sum up your fit, invite final questions, thank them, and state your follow-up.', tips: ['On video, look at the camera when you make your key point, not at your own face.', 'Send the follow-up within 24 hours: thanks, one line restating fit, no new demands.', 'Test camera, microphone, and background ten minutes before a virtual interview.'] },
          takeaway: 'Close with your fit in one sentence, follow up within a day, and control your video room like a real one.'
        }
      ]
    },
    {
      id: 'c1-daily-conversation', title: 'Module 10 — Daily Conversation', subtitle: 'Everyday talk, naturally',
      lessons: [
        {
          id: 'c1-daily-greetings', title: 'Greetings & Introductions',
          intro: 'Warm, natural ways to meet people, ask how they are, and close a first conversation well.',
          items: [
            { term: 'It’s lovely to finally meet you.', meaning: 'A warm greeting when you have heard about someone before meeting them.', example: 'It’s lovely to finally meet you — Priya talks about you all the time.' },
            { term: 'How have you been keeping?', meaning: 'A friendly way to ask how someone’s life and health have been.', example: 'How have you been keeping? I haven’t seen you since the wedding.' },
            { term: 'What have you been up to lately?', meaning: 'Asking what someone has been doing recently.', example: 'What have you been up to lately? Still working in Hyderabad?' },
            { term: 'Please, call me …', meaning: 'Inviting someone to use your first name or a shorter name.', example: 'Please, call me Ravi — everyone at work does.' },
            { term: 'I don’t think we’ve been introduced.', meaning: 'A polite way to introduce yourself to a stranger in a group.', example: 'I don’t think we’ve been introduced. I’m Meena, Arun’s sister.' },
            { term: 'We must get together again soon.', meaning: 'A warm closing that suggests meeting again, without fixing a date.', example: 'This was lovely. We must get together again soon.' }
          ],
          dialogue: { title: 'Meeting a friend’s colleague', scene: 'Meena meets Ravi at a small house party and they introduce themselves properly.',
            lines: [
              { who: 'Meena', text: 'I don’t think we’ve been introduced. I’m Meena, Arun’s sister.' },
              { who: 'Ravi', text: 'It’s lovely to finally meet you, Meena. Arun mentions you often.' },
              { who: 'Meena', text: 'Please, call me Meenu — that’s what family calls me.' },
              { who: 'Ravi', text: 'Meenu it is. So, what have you been up to lately?' },
              { who: 'Meena', text: 'Mostly work, and a lot of cooking at weekends. How have you been keeping?' },
              { who: 'Ravi', text: 'Very well, thanks — busy, but good busy.' },
              { who: 'Meena', text: 'I’m glad. We must get together again soon, properly this time.' },
              { who: 'Ravi', text: 'I’d like that. Let’s not leave it another year.' }
            ] },
          practice: { task: 'Speak for 60 seconds: introduce yourself to a friend of a friend — your name, what you do, and one friendly question back.', tips: ['Smile with your voice; a warm tone matters more than perfect grammar.', 'Ask one follow-up question about their answer, not five new questions.', 'Close warmly with “we must get together again soon”.'] },
          takeaway: 'A good introduction is short, warm, and curious about the other person.'
        },
        {
          id: 'c1-daily-shopping', title: 'Shopping & Bargaining',
          intro: 'Browse without pressure, ask about sizes, and bargain politely without sounding rude.',
          items: [
            { term: 'I’m just browsing for now, thanks.', meaning: 'Telling a shop assistant you are looking, not ready to buy.', example: 'I’m just browsing for now, thanks — I’ll call you if I need help.' },
            { term: 'Do you have this in a smaller size?', meaning: 'Asking for the same item in a different size.', example: 'I like this shirt. Do you have this in a smaller size?' },
            { term: 'Is that your best price?', meaning: 'A polite way to ask whether the price can come down.', example: 'Nine hundred is a bit much for me. Is that your best price?' },
            { term: 'Could you do it for …?', meaning: 'Offering the price you are willing to pay.', example: 'Could you do it for seven hundred? I’ll pay in cash right now.' },
            { term: 'I’ll take it — could you wrap it, please?', meaning: 'Agreeing to buy, and asking for gift wrapping.', example: 'I’ll take it — could you wrap it, please? It’s a birthday gift.' },
            { term: 'Can I pay by card, or is cash better?', meaning: 'Asking which payment method the shop prefers.', example: 'Can I pay by card, or is cash better for you?' }
          ],
          dialogue: { title: 'Buying a gift at the market', scene: 'Kavya finds a scarf she likes and negotiates gently with the seller.',
            lines: [
              { who: 'Seller', text: 'Good morning! Looking for anything special today?' },
              { who: 'Kavya', text: 'I’m just browsing for now, thanks. Actually, this scarf is lovely.' },
              { who: 'Seller', text: 'Good choice. That one is nine hundred rupees.' },
              { who: 'Kavya', text: 'That’s a bit more than I planned. Is that your best price?' },
              { who: 'Seller', text: 'For you, eight hundred — final price.' },
              { who: 'Kavya', text: 'Could you do it for seven hundred? I’ll pay in cash right now.' },
              { who: 'Seller', text: 'Seven fifty, and we have a deal.' },
              { who: 'Kavya', text: 'Done. I’ll take it — could you wrap it, please?' }
            ] },
          practice: { task: 'Speak for 60 seconds: role-play buying a gift — browse, ask the price, bargain once politely, then agree and pay.', tips: ['Soften every request with “could you” and “please”.', 'Name your price once, then be ready to meet in the middle.', 'Smile while you bargain; tone keeps it friendly, not a fight.'] },
          takeaway: 'Polite bargaining is simple: ask, offer, meet in the middle, and thank them.'
        },
        {
          id: 'c1-daily-travel-directions', title: 'Travel & Directions',
          intro: 'Ask the way clearly, check how far it is, and recover gracefully when you take a wrong turn.',
          items: [
            { term: 'Excuse me, am I heading the right way for …?', meaning: 'Checking your direction with a stranger, politely.', example: 'Excuse me, am I heading the right way for the railway station?' },
            { term: 'How long does it take on foot?', meaning: 'Asking the walking time, not the distance.', example: 'How long does it take on foot — ten minutes, or more?' },
            { term: 'Is it within walking distance?', meaning: 'Asking whether you can walk there comfortably.', example: 'Is the museum within walking distance, or should we take a bus?' },
            { term: 'Which stop should I get off at?', meaning: 'Asking where to leave a bus or train.', example: 'Which stop should I get off at for the university?' },
            { term: 'Could you point it out on the map?', meaning: 'Asking someone to show the place, not just describe it.', example: 'Could you point it out on the map? I’m not from around here.' },
            { term: 'I seem to have taken a wrong turn.', meaning: 'Admitting you went the wrong way, calmly.', example: 'I seem to have taken a wrong turn — this street looks unfamiliar.' }
          ],
          dialogue: { title: 'Finding the station in a new town', scene: 'Arun stops a passer-by to check he is walking towards the station.',
            lines: [
              { who: 'Arun', text: 'Excuse me, am I heading the right way for the railway station?' },
              { who: 'Passer-by', text: 'Almost — you want the second left, not this one.' },
              { who: 'Arun', text: 'I seem to have taken a wrong turn, then. How long does it take on foot?' },
              { who: 'Passer-by', text: 'About fifteen minutes from here. It’s within walking distance, easily.' },
              { who: 'Arun', text: 'Could you point it out on the map, just so I’m sure?' },
              { who: 'Passer-by', text: 'Of course. Here — follow this road, and the station is on your right.' },
              { who: 'Arun', text: 'Perfect, thank you. And if I take the bus instead, which stop should I get off at?' },
              { who: 'Passer-by', text: 'Station Road. But honestly, walking is quicker at this hour.' }
            ] },
          practice: { task: 'Speak for 60 seconds: ask a stranger the way to a place you know — check the direction, the walking time, and the nearest stop.', tips: ['Start with “excuse me” and name the place clearly.', 'Repeat the directions back once to check you understood.', 'Always thank them, even if the answer is “I don’t know”.'] },
          takeaway: 'Ask, repeat back, and thank — three small steps that get you anywhere.'
        },
        {
          id: 'c1-daily-doctor', title: 'At the Doctor',
          intro: 'Describe symptoms clearly — what hurts, since when, and what you need before you leave.',
          items: [
            { term: 'I’ve had a sore throat since Tuesday.', meaning: 'Naming the symptom and how long you have had it.', example: 'I’ve had a sore throat since Tuesday, and it’s getting worse.' },
            { term: 'It hurts when I swallow.', meaning: 'Saying exactly when the pain happens.', example: 'It hurts when I swallow, even when I drink water.' },
            { term: 'I’m allergic to penicillin.', meaning: 'Telling the doctor about a medicine allergy before treatment.', example: 'Before you prescribe anything — I’m allergic to penicillin.' },
            { term: 'How often should I take this?', meaning: 'Checking the dose schedule for a medicine.', example: 'How often should I take this — twice a day, or three times?' },
            { term: 'Should I come back if it doesn’t clear up?', meaning: 'Asking what to do if you do not get better.', example: 'Should I come back if it doesn’t clear up in a few days?' },
            { term: 'Could I have a note for work, please?', meaning: 'Asking for a medical certificate for your employer.', example: 'Could I have a note for work, please? They’ll ask for one.' }
          ],
          dialogue: { title: 'A visit to the clinic', scene: 'Divya sees Dr Khan about a sore throat that is not improving.',
            lines: [
              { who: 'Dr Khan', text: 'Come in, Divya. What seems to be the problem?' },
              { who: 'Divya', text: 'I’ve had a sore throat since Tuesday, and it hurts when I swallow.' },
              { who: 'Dr Khan', text: 'Any fever? And are you allergic to any medicines?' },
              { who: 'Divya', text: 'A slight fever last night. And yes — I’m allergic to penicillin.' },
              { who: 'Dr Khan', text: 'Noted. This syrup should help. Take it after food.' },
              { who: 'Divya', text: 'How often should I take this?' },
              { who: 'Dr Khan', text: 'Three times a day for five days. Rest your voice, too.' },
              { who: 'Divya', text: 'Should I come back if it doesn’t clear up? And could I have a note for work, please?' }
            ] },
          practice: { task: 'Speak for 60 seconds: describe an illness to a doctor — the symptom, since when, any allergy, and two questions before you leave.', tips: ['Say since when in the first sentence; doctors always ask.', 'Mention allergies before the prescription, not after.', 'Repeat the dose back: “three times a day, after food”.'] },
          takeaway: 'Symptom, since when, allergies, dose — say those four and the visit goes smoothly.'
        },
        {
          id: 'c1-daily-office-small-talk', title: 'Office Small Talk',
          intro: 'The short, friendly exchanges that make a workplace feel human — before meetings and over coffee.',
          items: [
            { term: 'Did you have a good weekend?', meaning: 'The classic Monday-morning opener at work.', example: 'Morning! Did you have a good weekend?' },
            { term: 'How’s your morning going so far?', meaning: 'A light check-in during the working day.', example: 'How’s your morning going so far — busy, or manageable?' },
            { term: 'Fancy a coffee before the meeting?', meaning: 'Inviting a colleague for coffee, casually.', example: 'Fancy a coffee before the meeting? We have ten minutes.' },
            { term: 'I’ll let you get on with your day.', meaning: 'A polite way to end a chat and free the other person.', example: 'Anyway, I’ll let you get on with your day. See you at three.' },
            { term: 'Give me a shout if you need a hand.', meaning: 'Offering help in a relaxed, informal way.', example: 'Give me a shout if you need a hand with those slides.' },
            { term: 'Let’s catch up properly later.', meaning: 'Suggesting a longer chat when you both have time.', example: 'I have to run, but let’s catch up properly later this week.' }
          ],
          dialogue: { title: 'Monday morning by the coffee machine', scene: 'Nikhil and Sara swap weekend news before the team meeting.',
            lines: [
              { who: 'Sara', text: 'Morning, Nikhil. Did you have a good weekend?' },
              { who: 'Nikhil', text: 'Lovely, thanks — mostly family and too much food. You?' },
              { who: 'Sara', text: 'Quiet one. How’s your morning going so far?' },
              { who: 'Nikhil', text: 'Busy already. Fancy a coffee before the meeting?' },
              { who: 'Sara', text: 'Please. I need one before I face that spreadsheet.' },
              { who: 'Nikhil', text: 'Give me a shout if you need a hand with it later.' },
              { who: 'Sara', text: 'I might take you up on that. Let’s catch up properly later, yes?' },
              { who: 'Nikhil', text: 'Deal. I’ll let you get on with your day — see you in the meeting.' }
            ] },
          practice: { task: 'Speak for 60 seconds: a Monday-morning chat with a colleague — weekend, coffee, an offer of help, and a friendly close.', tips: ['Keep answers short and throw the question back: “You?”', 'Offer help specifically — “with those slides” beats a vague offer.', 'End cleanly with “I’ll let you get on with your day”.'] },
          takeaway: 'Small talk is not small — it is how colleagues become people you trust.'
        },
        {
          id: 'c1-daily-phone-calls', title: 'Phone Calls',
          intro: 'Answer, ask for someone, take a message, and handle a bad line — all without panic.',
          items: [
            { term: 'Hello, this is … speaking.', meaning: 'Introducing yourself when you answer or make a call.', example: 'Hello, this is Ananya speaking. How can I help?' },
            { term: 'Could I speak to …, please?', meaning: 'Asking for a specific person, politely.', example: 'Could I speak to Mr Verma, please? It’s about tomorrow’s delivery.' },
            { term: 'I’m afraid she’s not available right now.', meaning: 'Saying someone cannot come to the phone, softly.', example: 'I’m afraid she’s not available right now — she’s in a meeting.' },
            { term: 'Could you ask him to call me back?', meaning: 'Leaving a message asking for a return call.', example: 'Could you ask him to call me back this evening, please?' },
            { term: 'Sorry, the line is breaking up.', meaning: 'Saying the sound keeps cutting out.', example: 'Sorry, the line is breaking up — could you say that again?' },
            { term: 'Let me just grab a pen.', meaning: 'Buying a moment to write down a number or message.', example: 'Let me just grab a pen. Right — go ahead, I’m listening.' }
          ],
          dialogue: { title: 'Calling the office', scene: 'Rohan phones to reach Mr Verma and leaves a message instead.',
            lines: [
              { who: 'Ananya', text: 'Good afternoon, Verma Traders. This is Ananya speaking.' },
              { who: 'Rohan', text: 'Hello, Ananya. Could I speak to Mr Verma, please?' },
              { who: 'Ananya', text: 'I’m afraid he’s not available right now — he’s with a client.' },
              { who: 'Rohan', text: 'No problem. Could you ask him to call me back this evening?' },
              { who: 'Ananya', text: 'Of course. Let me just grab a pen — your number, please?' },
              { who: 'Rohan', text: 'It’s nine eight … sorry, can you hear me?' },
              { who: 'Ananya', text: 'Sorry, the line is breaking up. Could you repeat the last digits?' },
              { who: 'Rohan', text: 'Four five. Thank you — I’ll wait for his call.' }
            ] },
          practice: { task: 'Speak for 60 seconds: make a call, ask for someone who is unavailable, and leave a clear message with your number.', tips: ['Say your name first, then who you want and why.', 'Spell difficult names slowly, letter by letter.', 'Repeat phone numbers back in small groups of digits.'] },
          takeaway: 'Name, reason, message, number — a good phone call covers all four in a minute.'
        },
        {
          id: 'c1-daily-restaurants', title: 'Restaurants',
          intro: 'Book the table, order with confidence, and close the meal with a compliment and the bill.',
          items: [
            { term: 'A table for two, please — by the window if possible.', meaning: 'Asking for a table, with a soft preference added.', example: 'A table for two, please — by the window if possible.' },
            { term: 'Could we see the menu, please?', meaning: 'Asking for the menu politely.', example: 'Could we see the menu, please? And some water, when you have a moment.' },
            { term: 'What would you recommend?', meaning: 'Asking the waiter for their best suggestion.', example: 'Everything looks good. What would you recommend for a first visit?' },
            { term: 'I’ll go for the …, please.', meaning: 'Choosing your dish in a natural, relaxed way.', example: 'I’ll go for the grilled fish, please — with rice instead of fries.' },
            { term: 'Could we have the bill, please?', meaning: 'Asking to pay at the end of the meal.', example: 'That was wonderful. Could we have the bill, please?' },
            { term: 'That was delicious — compliments to the chef.', meaning: 'Praising the food and the cook who made it.', example: 'That was delicious — compliments to the chef, especially the dessert.' }
          ],
          dialogue: { title: 'Dinner for two', scene: 'Priya and Sam are seated, order on the waiter’s recommendation, and finish happily.',
            lines: [
              { who: 'Priya', text: 'Good evening. A table for two, please — by the window if possible.' },
              { who: 'Waiter', text: 'Of course, this way. Here is your table.' },
              { who: 'Sam', text: 'Thank you. Could we see the menu, please?' },
              { who: 'Waiter', text: 'Certainly. Would you like anything to drink first?' },
              { who: 'Priya', text: 'Just water for now. What would you recommend for a first visit?' },
              { who: 'Waiter', text: 'The grilled fish is our most loved dish.' },
              { who: 'Sam', text: 'Then I’ll go for the grilled fish, please. Priya?' },
              { who: 'Priya', text: 'The same for me. And later, could we have the bill with dessert? We’re in no hurry.' }
            ] },
          practice: { task: 'Speak for 60 seconds: a full restaurant visit — table, menu, recommendation, your order, a compliment, and the bill.', tips: ['Add “if possible” to preferences; it sounds polite, not demanding.', 'Ask “what would you recommend?” — waiters know the kitchen best.', 'Say “I’ll go for…” instead of pointing and saying “this one”.'] },
          takeaway: 'Please, a recommendation, and a compliment — ordering well is mostly good manners.'
        },
        {
          id: 'c1-daily-weather-plans', title: 'Weather & Plans',
          intro: 'Talk about the weather like a local — and adjust plans gracefully when the sky changes its mind.',
          items: [
            { term: 'It looks like it’s going to pour.', meaning: 'Saying heavy rain is clearly on its way.', example: 'Take an umbrella — it looks like it’s going to pour.' },
            { term: 'It’s turned quite chilly, hasn’t it?', meaning: 'Noticing the cold and inviting agreement.', example: 'It’s turned quite chilly, hasn’t it? I should have brought a jacket.' },
            { term: 'The forecast says rain later.', meaning: 'Reporting what the weather report predicts.', example: 'The forecast says rain later, so let’s leave early.' },
            { term: 'Let’s make the most of the sunshine.', meaning: 'Enjoying good weather while it lasts.', example: 'Let’s make the most of the sunshine and eat outside today.' },
            { term: 'We could always move it indoors.', meaning: 'Offering a backup plan if the weather turns.', example: 'If it rains, we could always move it indoors — no problem.' },
            { term: 'It should clear up by the afternoon.', meaning: 'Saying the bad weather will probably pass.', example: 'Don’t cancel yet — it should clear up by the afternoon.' }
          ],
          dialogue: { title: 'A picnic under a grey sky', scene: 'Latha and Imran decide whether to keep their picnic plans.',
            lines: [
              { who: 'Latha', text: 'Look at those clouds. It looks like it’s going to pour.' },
              { who: 'Imran', text: 'The forecast says rain later, but only after four.' },
              { who: 'Latha', text: 'And it’s turned quite chilly, hasn’t it?' },
              { who: 'Imran', text: 'A little. But it should clear up by the afternoon, honestly.' },
              { who: 'Latha', text: 'So we keep the picnic?' },
              { who: 'Imran', text: 'Let’s make the most of the sunshine while we have it.' },
              { who: 'Latha', text: 'Agreed — and if the rain arrives early, we could always move it indoors.' },
              { who: 'Imran', text: 'Exactly. I’ll bring the umbrella, just in case.' }
            ] },
          practice: { task: 'Speak for 60 seconds: plan a day out with a friend, react to a changing forecast, and agree a backup plan.', tips: ['Use “it looks like…” for what you can see, “the forecast says…” for reports.', 'Add “hasn’t it?” to invite the other person to agree.', 'Always offer a backup: “we could always…” keeps plans alive.'] },
          takeaway: 'Weather talk is really plan talk — notice, predict, and keep a backup ready.'
        },
        {
          id: 'c1-daily-family-home', title: 'Family & Home',
          intro: 'The warm language of home — welcoming guests, sharing chores, and everyday family routines.',
          items: [
            { term: 'Make yourself at home.', meaning: 'Telling a guest to relax and feel comfortable.', example: 'Come in, sit down — make yourself at home.' },
            { term: 'Help yourself to tea.', meaning: 'Inviting someone to take food or drink freely.', example: 'Help yourself to tea and biscuits; the kettle’s just boiled.' },
            { term: 'I’ll put the kettle on.', meaning: 'Offering to make tea or coffee for everyone.', example: 'You look tired. Sit down, I’ll put the kettle on.' },
            { term: 'Whose turn is it to wash up?', meaning: 'Asking who should clean the dishes this time.', example: 'Dinner’s done. Whose turn is it to wash up tonight?' },
            { term: 'The children are fast asleep.', meaning: 'Saying the children are deeply asleep.', example: 'Keep your voice down — the children are fast asleep.' },
            { term: 'We usually get together on Sundays.', meaning: 'Describing a regular family routine.', example: 'We usually get together on Sundays for lunch at Amma’s house.' }
          ],
          dialogue: { title: 'A guest at home', scene: 'Auntie Lakshmi welcomes her nephew home and the family settles in for tea.',
            lines: [
              { who: 'Lakshmi', text: 'Come in, come in! Make yourself at home.' },
              { who: 'Varun', text: 'Thank you, Auntie. The house smells wonderful.' },
              { who: 'Lakshmi', text: 'Sit down. I’ll put the kettle on — help yourself to tea when it’s ready.' },
              { who: 'Varun', text: 'You spoil me. Where are the little ones?' },
              { who: 'Lakshmi', text: 'The children are fast asleep, thank goodness. Peace at last.' },
              { who: 'Varun', text: 'We usually get together on Sundays, but I couldn’t wait this week.' },
              { who: 'Lakshmi', text: 'You’re welcome any day. Now — whose turn is it to wash up after lunch?' },
              { who: 'Varun', text: 'Mine, Auntie. It’s the least I can do.' }
            ] },
          practice: { task: 'Speak for 60 seconds: welcome a guest to your home — offer tea, describe your family routine, and share one chore.', tips: ['Use “make yourself at home” in the first minute; guests relax at once.', 'Offer, don’t ask vaguely: “I’ll put the kettle on” is warmer.', 'Describe routines with “usually” and a day of the week.'] },
          takeaway: 'Home English is hospitality English — welcome, offer, and share the work.'
        },
        {
          id: 'c1-daily-emergencies', title: 'Emergencies & Help',
          intro: 'Stay calm and be clear when something goes wrong — the sentences that get help fast.',
          items: [
            { term: 'Please call an ambulance.', meaning: 'Asking someone to phone for emergency medical help.', example: 'He’s collapsed. Please call an ambulance, quickly.' },
            { term: 'There’s been an accident.', meaning: 'Reporting that an accident has just happened.', example: 'There’s been an accident on the main road — two cars are involved.' },
            { term: 'Stay calm — help is on the way.', meaning: 'Reassuring someone while help is coming.', example: 'Stay calm — help is on the way. I’ll stay with you.' },
            { term: 'I’m locked out of the house.', meaning: 'Saying you cannot get in because the door is locked.', example: 'I’m locked out of the house and my keys are inside.' },
            { term: 'My bag has been stolen.', meaning: 'Reporting a theft clearly and directly.', example: 'My bag has been stolen — my phone and wallet were in it.' },
            { term: 'Is there a pharmacy nearby that’s still open?', meaning: 'Asking for a chemist that has not closed yet.', example: 'Is there a pharmacy nearby that’s still open at this hour?' }
          ],
          dialogue: { title: 'Helping after a fall', scene: 'Sunita finds an elderly neighbour who has fallen and organises help calmly.',
            lines: [
              { who: 'Sunita', text: 'Mr Rao, are you hurt? Don’t try to get up yet.' },
              { who: 'Mr Rao', text: 'My ankle… I slipped on the steps.' },
              { who: 'Sunita', text: 'Stay calm — help is on the way. I’m calling your son now.' },
              { who: 'Passer-by', text: 'What happened here?' },
              { who: 'Sunita', text: 'There’s been an accident — he’s fallen. Please call an ambulance.' },
              { who: 'Passer-by', text: 'Calling now. Do you need anything else?' },
              { who: 'Sunita', text: 'Is there a pharmacy nearby that’s still open? We may need a bandage.' },
              { who: 'Mr Rao', text: 'Thank you, both of you. I feel safer already.' }
            ] },
          practice: { task: 'Speak for 60 seconds: report an emergency — what happened, where, who needs help, and what you need right now.', tips: ['Lead with what happened and where; details come second.', 'Speak slowly and clearly — calm voices get faster help.', 'Reassure the person: “stay calm, help is on the way”.'] },
          takeaway: 'In an emergency, short clear sentences save time — what, where, and what you need.'
        }
      ]
    },
    {
      id: 'c1-advanced-writing', title: 'Module 11 — Advanced Writing', subtitle: 'Emails, reports & formal writing',
      lessons: [
        {
          id: 'c1-write-email-structure', title: 'Professional Email Structure',
          intro: 'A good work email has five parts: a clear subject, a greeting, the purpose in line one, the details, and one clear ask.',
          items: [
            { term: 'A subject line that says what you need', meaning: 'The subject tells the reader the action and the deadline before they open the email.', example: 'Subject: Approval needed — travel budget by Friday.' },
            { term: 'Dear Ms Rao,', meaning: 'A formal greeting when you know the person’s name and title.', example: 'Dear Ms Rao, I am writing about the March invoice.' },
            { term: 'I am writing regarding …', meaning: 'Stating your purpose in the very first line.', example: 'I am writing regarding the delivery scheduled for Monday.' },
            { term: 'Please find attached …', meaning: 'Telling the reader a file is attached to the email.', example: 'Please find attached the signed agreement for your records.' },
            { term: 'Could you confirm by Friday?', meaning: 'One clear request with a date, so the reader knows exactly what to do.', example: 'Could you confirm by Friday whether the venue is booked?' },
            { term: 'Kind regards,', meaning: 'A polite, professional sign-off before your name.', example: 'Kind regards, Arun Sharma, Operations Team.' }
          ],
          dialogue: { title: 'Reviewing a draft email', scene: 'Meera reads Arun’s draft email to a client and helps him sharpen it.', lines: [
            { who: 'Arun', text: 'Meera, could you look at this email before I send it?' },
            { who: 'Meera', text: 'Of course. First, your subject line just says “Hello” — make it say what you need.' },
            { who: 'Arun', text: 'How about “Approval needed — travel budget by Friday”?' },
            { who: 'Meera', text: 'Much better. Then open with “Dear Ms Rao,” and state the purpose in line one.' },
            { who: 'Arun', text: '“I am writing regarding the travel budget for the Chennai trip.”' },
            { who: 'Meera', text: 'Good. Add “please find attached the cost breakdown”, then one clear ask.' },
            { who: 'Arun', text: '“Could you confirm by Friday?” And I will sign off with “Kind regards”.' },
            { who: 'Meera', text: 'Perfect. Short, clear, and she knows exactly what to do.' }
          ] },
          practice: { task: 'Write a five-line work email: subject with an action and date, greeting, purpose in line one, one detail, one clear ask, sign-off. Then read it aloud.', tips: ['If the subject does not say what you need, rewrite it first.', 'One email, one main ask — split extra topics into a second email.', 'Read it aloud once; if you run out of breath, a sentence is too long.'] },
          takeaway: 'Subject, purpose, detail, ask, sign-off — five parts, and your email does its job.'
        },
        {
          id: 'c1-write-formal-requests', title: 'Formal Requests',
          intro: 'Asking a senior person or an office for something? Formal requests are polite, specific, and easy to say yes to.',
          items: [
            { term: 'I would be grateful if you could …', meaning: 'A very polite way to ask for help or a favour.', example: 'I would be grateful if you could share the attendance list.' },
            { term: 'Would it be possible to …?', meaning: 'Asking whether something can be done, without demanding it.', example: 'Would it be possible to move the meeting to Thursday?' },
            { term: 'At your earliest convenience', meaning: 'As soon as you reasonably can — polite, not urgent.', example: 'Please sign the form at your earliest convenience.' },
            { term: 'I would appreciate your guidance on …', meaning: 'Asking a senior person for advice, respectfully.', example: 'I would appreciate your guidance on choosing between the two vendors.' },
            { term: 'Please let me know if you need anything further.', meaning: 'Offering more information if the reader needs it.', example: 'The documents are attached. Please let me know if you need anything further.' },
            { term: 'Thank you for your time and consideration.', meaning: 'A formal closing thank-you for a request.', example: 'Thank you for your time and consideration. I look forward to your reply.' }
          ],
          dialogue: { title: 'Requesting a deadline extension', scene: 'Kavya drafts a formal request to her manager, Mr Iyer, and reads it to a colleague.', lines: [
            { who: 'Kavya', text: 'I need two more days for the report. How does this sound?' },
            { who: 'Ravi', text: 'Read it to me.' },
            { who: 'Kavya', text: '“Dear Mr Iyer, would it be possible to extend the report deadline to Monday?”' },
            { who: 'Ravi', text: 'Polite and clear. What reason did you give?' },
            { who: 'Kavya', text: '“The sales figures arrive on Friday. I would be grateful if you could allow the extra time.”' },
            { who: 'Ravi', text: 'Good. End by offering anything else he might need.' },
            { who: 'Kavya', text: '“Please let me know if you need anything further. Thank you for your time and consideration.”' },
            { who: 'Ravi', text: 'Send it. That is exactly how a formal request should sound.' }
          ] },
          practice: { task: 'Write a formal request of six to eight lines: ask a senior person for an extension, a document, or guidance. Then read it aloud.', tips: ['Say what you need in the first two lines — do not build up to it.', 'Give one honest reason; a long story weakens a request.', 'Make saying yes easy: name the date, the file, or the exact help.'] },
          takeaway: 'A formal request is polite, specific, and short — the reader should be able to say yes in one line.'
        },
        {
          id: 'c1-write-reports', title: 'Writing Reports',
          intro: 'A report answers three questions: what did you look at, what did you find, and what should happen next?',
          items: [
            { term: 'This report examines …', meaning: 'Opening a report by stating its subject and scope.', example: 'This report examines customer complaints received between January and March.' },
            { term: 'The findings suggest that …', meaning: 'Presenting what the evidence points to, carefully.', example: 'The findings suggest that most delays happen at the packing stage.' },
            { term: 'Compared with last quarter, …', meaning: 'Comparing new figures with an earlier period.', example: 'Compared with last quarter, complaints fell by eighteen percent.' },
            { term: 'A key concern is …', meaning: 'Highlighting the most important problem in the findings.', example: 'A key concern is the rising cost of returned parcels.' },
            { term: 'Based on the evidence, we recommend …', meaning: 'Moving from findings to a clear recommendation.', example: 'Based on the evidence, we recommend adding a second packing shift.' },
            { term: 'To conclude, our recommendation is …', meaning: 'Closing the report by repeating the main recommendation.', example: 'To conclude, our recommendation is to trial the new shift for one month.' }
          ],
          dialogue: { title: 'Discussing a draft report', scene: 'Analyst Sana walks her manager through the first draft of a quarterly report.', lines: [
            { who: 'Sana', text: 'The draft opens with “This report examines complaints from January to March.”' },
            { who: 'Manager', text: 'Clear. What do the findings say?' },
            { who: 'Sana', text: 'The findings suggest that most delays happen at the packing stage.' },
            { who: 'Manager', text: 'And compared with last quarter?' },
            { who: 'Sana', text: 'Complaints fell by eighteen percent, but a key concern is the cost of returns.' },
            { who: 'Manager', text: 'So what do you recommend we do?' },
            { who: 'Sana', text: 'Based on the evidence, we recommend a second packing shift for one month.' },
            { who: 'Manager', text: 'Good — findings first, recommendation last. That is a report.' }
          ] },
          practice: { task: 'Write a short report of eight lines about something you know well: what you examined, two findings, one concern, one recommendation. Then read it aloud.', tips: ['Put numbers in the findings; opinions belong in the recommendation.', 'One finding per sentence keeps a report easy to scan.', 'End with the action, not with more data.'] },
          takeaway: 'Examined, found, recommend — a report that answers those three questions is finished.'
        },
        {
          id: 'c1-write-proposals', title: 'Writing Proposals',
          intro: 'A proposal sells an idea on paper: what you will do, why it helps, what it costs, and when it will be done.',
          items: [
            { term: 'We propose to …', meaning: 'Stating your plan clearly at the start of a proposal.', example: 'We propose to train forty support staff over six weeks.' },
            { term: 'The main benefit would be …', meaning: 'Naming the biggest advantage for the reader.', example: 'The main benefit would be faster replies to customer tickets.' },
            { term: 'The estimated cost is …', meaning: 'Giving the expected price, honestly and early.', example: 'The estimated cost is two lakh rupees, including materials.' },
            { term: 'We aim to complete this by …', meaning: 'Giving a clear finishing date for the work.', example: 'We aim to complete this by the end of September.' },
            { term: 'The risks are manageable because …', meaning: 'Answering worries before the reader raises them.', example: 'The risks are manageable because training happens in small batches.' },
            { term: 'We would welcome the opportunity to discuss this further.', meaning: 'A polite closing that invites a meeting.', example: 'We would welcome the opportunity to discuss this further at your office.' }
          ],
          dialogue: { title: 'Presenting a training proposal', scene: 'Consultant Dev explains his written proposal to a client, Ms Thomas.', lines: [
            { who: 'Ms Thomas', text: 'I have your proposal, Dev. Talk me through it briefly.' },
            { who: 'Dev', text: 'We propose to train forty support staff over six weeks.' },
            { who: 'Ms Thomas', text: 'What would we gain from that?' },
            { who: 'Dev', text: 'The main benefit would be faster, more consistent replies to tickets.' },
            { who: 'Ms Thomas', text: 'And the cost?' },
            { who: 'Dev', text: 'The estimated cost is two lakh rupees, and we aim to complete this by September.' },
            { who: 'Ms Thomas', text: 'My worry is taking staff away from their desks.' },
            { who: 'Dev', text: 'The risks are manageable because we train in small batches. We would welcome the opportunity to discuss this further.' }
          ] },
          practice: { task: 'Write a six-line proposal for an idea at your workplace or home: the plan, the benefit, the cost, the date, the risk. Then read it aloud.', tips: ['Lead with the benefit to the reader, not with your effort.', 'Never hide the cost — a late surprise kills trust.', 'Name one risk and your answer to it; silence looks like blindness.'] },
          takeaway: 'Plan, benefit, cost, date, risk — answer those five and your proposal is credible.'
        },
        {
          id: 'c1-write-complaints', title: 'Writing Complaints',
          intro: 'A written complaint works when it is calm, factual, and clear about the fix you want — anger on paper rarely helps.',
          items: [
            { term: 'I am writing to express my concern about …', meaning: 'Opening a complaint firmly but politely.', example: 'I am writing to express my concern about the damaged washing machine delivered on Monday.' },
            { term: 'On 12 May, I ordered …', meaning: 'Giving the exact date and facts of what happened.', example: 'On 12 May, I ordered a washing machine from your online store.' },
            { term: 'Despite two follow-up calls, …', meaning: 'Showing you already tried to solve it politely.', example: 'Despite two follow-up calls, no technician has visited our home.' },
            { term: 'This has caused considerable inconvenience.', meaning: 'Stating the effect on you, without exaggerating.', example: 'This has caused considerable inconvenience, as we have been without a machine for two weeks.' },
            { term: 'I would appreciate a full refund.', meaning: 'Naming the exact remedy you want.', example: 'I would appreciate a full refund to my original payment method.' },
            { term: 'Please resolve this matter within seven days.', meaning: 'Setting a clear, reasonable deadline for action.', example: 'Please resolve this matter within seven days and confirm by email.' }
          ],
          dialogue: { title: 'A complaint that gets answered', scene: 'Nisha reads her complaint letter to her brother before sending it to the store.', lines: [
            { who: 'Nisha', text: 'Listen to this: “I am writing to express my concern about the damaged machine.”' },
            { who: 'Brother', text: 'Firm but polite. Did you give the facts?' },
            { who: 'Nisha', text: '“On 12 May, I ordered a washing machine. It arrived with a cracked drum.”' },
            { who: 'Brother', text: 'And the calls you made?' },
            { who: 'Nisha', text: '“Despite two follow-up calls, no technician has visited.”' },
            { who: 'Brother', text: 'Now tell them exactly what you want.' },
            { who: 'Nisha', text: '“I would appreciate a full refund. Please resolve this matter within seven days.”' },
            { who: 'Brother', text: 'That will get an answer. Calm facts beat angry words every time.' }
          ] },
          practice: { task: 'Write a complaint of seven lines about a late delivery or a faulty product: facts with dates, what you already tried, the fix you want, a deadline. Then read it aloud.', tips: ['Facts and dates first; feelings in one line only.', 'Ask for one specific remedy — refund, repair, or replacement.', 'Never threaten in the first letter; keep that door closed.'] },
          takeaway: 'Calm facts, a named remedy, and a deadline — that is a complaint companies answer.'
        },
        {
          id: 'c1-write-meeting-follow-ups', title: 'Meeting Follow-Ups',
          intro: 'Meetings fade from memory within a day. A short follow-up email fixes the decisions and who owns each action.',
          items: [
            { term: 'Thank you all for meeting today.', meaning: 'Opening a follow-up email warmly and briefly.', example: 'Thank you all for meeting today to finalise the launch plan.' },
            { term: 'As discussed, …', meaning: 'Referring back to what was agreed in the meeting.', example: 'As discussed, the launch moves to the first week of October.' },
            { term: 'To summarise the key decisions, …', meaning: 'Listing the decisions, not the whole discussion.', example: 'To summarise the key decisions, we approved the budget and the new vendor.' },
            { term: 'Action: Ravi to send the draft by Tuesday.', meaning: 'Naming one owner and one date for each task.', example: 'Action: Ravi to send the draft by Tuesday; Meera to review by Thursday.' },
            { term: 'Please correct me if I have missed anything.', meaning: 'Inviting corrections while memories are fresh.', example: 'Please correct me if I have missed anything from our discussion.' },
            { term: 'Our next meeting is scheduled for …', meaning: 'Closing with the date everyone should keep free.', example: 'Our next meeting is scheduled for Monday at eleven in the same room.' }
          ],
          dialogue: { title: 'Sending the follow-up', scene: 'After a project meeting, Priya drafts the follow-up email with her teammate.', lines: [
            { who: 'Priya', text: 'I will send the follow-up now, while it is fresh.' },
            { who: 'Teammate', text: 'Start with a thank-you, then the decisions.' },
            { who: 'Priya', text: '“Thank you all for meeting today. As discussed, the launch moves to October.”' },
            { who: 'Teammate', text: 'Add the summary line so nobody has to guess.' },
            { who: 'Priya', text: '“To summarise the key decisions, we approved the budget and the new vendor.”' },
            { who: 'Teammate', text: 'Now the actions, with names and dates.' },
            { who: 'Priya', text: '“Action: Ravi to send the draft by Tuesday.” And I will ask them to correct me if I have missed anything.' },
            { who: 'Teammate', text: 'Finish with the next meeting date, and send it.' }
          ] },
          practice: { task: 'Write a follow-up email for a real or imagined meeting: thanks, two decisions, two actions with owners and dates, next meeting. Then read it aloud.', tips: ['Send it the same day; tomorrow the details blur.', 'Every action needs one name and one date — “the team” owns nothing.', 'List decisions, not the arguments that led to them.'] },
          takeaway: 'Decisions, owners, dates — a same-day follow-up turns talk into work.'
        },
        {
          id: 'c1-write-cv-cover-letter', title: 'CV & Cover Letter',
          intro: 'Your CV lists what you have done; your cover letter explains why it matters for this job. Both must be specific.',
          items: [
            { term: 'I am applying for the position of …', meaning: 'Opening a cover letter by naming the exact job.', example: 'I am applying for the position of senior support engineer advertised on your website.' },
            { term: 'With five years of experience in …', meaning: 'Summarising your background in one line.', example: 'With five years of experience in customer support, I handle escalations calmly.' },
            { term: 'In my current role, I …', meaning: 'Describing what you actually do now, with verbs.', example: 'In my current role, I train new joiners and maintain our help centre.' },
            { term: 'Key achievement: reduced processing time by 30%.', meaning: 'A CV line that shows a result with a number.', example: 'Key achievement: reduced ticket processing time by thirty percent in six months.' },
            { term: 'I would welcome the chance to discuss my application.', meaning: 'A confident, polite closing for a cover letter.', example: 'I would welcome the chance to discuss my application at your convenience.' },
            { term: 'References are available on request.', meaning: 'A standard CV line about people who can recommend you.', example: 'References are available on request from my current manager.' }
          ],
          dialogue: { title: 'Polishing a cover letter', scene: 'Mentor Farah reviews Nikhil’s cover letter for a support engineer role.', lines: [
            { who: 'Farah', text: 'Your first line should name the exact job. What have you written?' },
            { who: 'Nikhil', text: '“I am applying for the position of senior support engineer.”' },
            { who: 'Farah', text: 'Good. Now your experience in one line.' },
            { who: 'Nikhil', text: '“With five years of experience in customer support, I handle escalations calmly.”' },
            { who: 'Farah', text: 'Add what you do now, and one achievement with a number.' },
            { who: 'Nikhil', text: '“In my current role, I train new joiners. Key achievement: reduced processing time by thirty percent.”' },
            { who: 'Farah', text: 'Numbers make a CV believable. How do you close?' },
            { who: 'Nikhil', text: '“I would welcome the chance to discuss my application. References are available on request.”' }
          ] },
          practice: { task: 'Write four CV lines about your own work, each with a verb and a number, plus a two-line cover-letter opening. Then read them aloud.', tips: ['Start every CV line with a strong verb: reduced, trained, built, led.', 'A number beats an adjective — “thirty percent” beats “greatly”.', 'Tailor the cover letter to this job; a generic letter reads as generic.'] },
          takeaway: 'Verbs and numbers on the CV, relevance in the letter — specific always beats impressive-sounding.'
        },
        {
          id: 'c1-write-academic-tone', title: 'Academic Tone',
          intro: 'Academic writing is formal and careful: claims are supported, other views are answered, and certainty is earned.',
          items: [
            { term: 'This essay argues that …', meaning: 'Stating your main claim in the introduction.', example: 'This essay argues that remote work improves focus but weakens teamwork.' },
            { term: 'Evidence from recent studies indicates …', meaning: 'Supporting a claim with research, not opinion.', example: 'Evidence from recent studies indicates that sleep affects memory strongly.' },
            { term: 'However, this view overlooks …', meaning: 'Pointing out what an opposing view fails to consider.', example: 'However, this view overlooks the cost of training new staff.' },
            { term: 'A counterargument is that …', meaning: 'Presenting the other side fairly before answering it.', example: 'A counterargument is that online classes reduce classroom discussion.' },
            { term: 'These findings are consistent with …', meaning: 'Showing your results agree with earlier work.', example: 'These findings are consistent with surveys conducted in three other cities.' },
            { term: 'Further research is needed to …', meaning: 'Ending honestly by naming what is still unknown.', example: 'Further research is needed to confirm these results over a longer period.' }
          ],
          dialogue: { title: 'Tutor feedback on an essay', scene: 'Student Ananya discusses her essay draft with her tutor, Dr Bose.', lines: [
            { who: 'Dr Bose', text: 'Your opening is strong: “This essay argues that remote work improves focus.”' },
            { who: 'Ananya', text: 'I supported it with studies on sleep and memory.' },
            { who: 'Dr Bose', text: 'Good — evidence, not opinion. But have you answered the other side?' },
            { who: 'Ananya', text: 'I wrote, “A counterargument is that online classes reduce discussion.”' },
            { who: 'Dr Bose', text: 'And then? A counterargument needs your reply.' },
            { who: 'Ananya', text: '“However, this view overlooks the students who speak more in writing.”' },
            { who: 'Dr Bose', text: 'Excellent. How does the essay end?' },
            { who: 'Ananya', text: '“Further research is needed to confirm these results over a longer period.”' }
          ] },
          practice: { task: 'Write a short academic paragraph of six lines: a claim, evidence, a counterargument, your reply, and an honest ending. Then read it aloud.', tips: ['Replace “I think” with evidence or a careful “the findings suggest”.', 'Answer the counterargument; ignoring it looks like fear.', 'Avoid contractions and slang — academic tone is formal throughout.'] },
          takeaway: 'Claim, evidence, counterargument, reply — academic writing earns its certainty.'
        },
        {
          id: 'c1-write-concise-writing', title: 'Concise Writing',
          intro: 'Busy readers reward short writing. Concise does not mean rude or rushed — it means every word earns its place.',
          items: [
            { term: 'Cut every word that earns nothing.', meaning: 'Delete words that add no meaning to the sentence.', example: '“In my personal opinion” becomes simply “I think”.' },
            { term: 'Use strong verbs, not weak nouns.', meaning: 'Prefer “decide” over “make a decision”.', example: 'Write “we decided”, not “we made a decision”.' },
            { term: 'One idea per sentence.', meaning: 'Short sentences are easier to read and harder to misunderstand.', example: 'The server failed at noon. Backups restored service by two.' },
            { term: 'Put the main point first.', meaning: 'Busy readers may only read the first line.', example: '“The launch moves to October” comes before the reasons why.' },
            { term: 'Replace long phrases with short words.', meaning: '“Because” does the work of “due to the fact that”.', example: 'Write “because it rained”, not “due to the fact that it rained”.' },
            { term: 'Read it aloud and trim what trips you.', meaning: 'Your ear catches clumsy sentences your eye misses.', example: 'If you stumble reading a sentence, your reader will stumble too.' }
          ],
          dialogue: { title: 'Trimming a long paragraph', scene: 'Editor Lakshmi helps writer Rohan cut a bloated paragraph in half.', lines: [
            { who: 'Rohan', text: 'This paragraph is nine lines and says very little.' },
            { who: 'Lakshmi', text: 'Then cut every word that earns nothing. Start with the main point.' },
            { who: 'Rohan', text: 'The main point is the launch moves to October.' },
            { who: 'Lakshmi', text: 'Put that first. Then one idea per sentence.' },
            { who: 'Rohan', text: '“We made a decision to delay due to the fact that testing is incomplete.”' },
            { who: 'Lakshmi', text: 'Strong verbs, short words: “We delayed because testing is incomplete.”' },
            { who: 'Rohan', text: 'Half the length, twice as clear.' },
            { who: 'Lakshmi', text: 'Now read it aloud and trim whatever still trips you.' }
          ] },
          practice: { task: 'Take a paragraph you wrote recently and rewrite it at half the length without losing any fact. Then read both versions aloud.', tips: ['Hunt “due to the fact that”, “in order to”, and “at this point in time”.', 'If a sentence needs two commas and a dash, split it in two.', 'Cutting is editing, not losing — the meaning should get louder.'] },
          takeaway: 'Main point first, strong verbs, short sentences — concise writing respects the reader’s time.'
        },
        {
          id: 'c1-write-editing', title: 'Editing Your Own Writing',
          intro: 'Good writing is rewriting. Edit in passes: structure first, sentences second, spelling and facts last.',
          items: [
            { term: 'Leave it overnight before you edit.', meaning: 'Fresh eyes catch what tired eyes forgive.', example: 'Write the draft today; leave it overnight before you edit it tomorrow.' },
            { term: 'Check the structure before the sentences.', meaning: 'Fix the order of ideas before polishing words.', example: 'Move the recommendation up before you fix any commas.' },
            { term: 'Hunt for repeated words and ideas.', meaning: 'Repetition is the most common flaw in first drafts.', example: 'You used “important” four times — keep the strongest one.' },
            { term: 'Check names, numbers, and dates twice.', meaning: 'Small factual errors damage trust the most.', example: 'Is it Ms Rao or Ms Ravu? Is the deadline Friday or Monday?' },
            { term: 'Ask: would a stranger understand this?', meaning: 'Test your writing on someone with no background.', example: 'If a stranger needs your explanation, the text needs another line.' },
            { term: 'Proofread once, slowly, out loud.', meaning: 'A final slow pass catches typos silent reading skips.', example: 'Proofread the email once, slowly, out loud, before you press send.' }
          ],
          dialogue: { title: 'The final pass', scene: 'Writer Sara edits her proposal with her colleague Imran watching the process.', lines: [
            { who: 'Imran', text: 'You wrote that proposal yesterday. Editing already?' },
            { who: 'Sara', text: 'I left it overnight. Fresh eyes catch what tired eyes forgive.' },
            { who: 'Imran', text: 'Where do you start — spelling?' },
            { who: 'Sara', text: 'Structure first. The recommendation belongs on page one, not page three.' },
            { who: 'Imran', text: 'You keep deleting the word “important”.' },
            { who: 'Sara', text: 'Hunting repeated words. And I check names, numbers, and dates twice.' },
            { who: 'Imran', text: 'Would a stranger understand the pricing section?' },
            { who: 'Sara', text: 'Not yet — one more line. Then I proofread once, slowly, out loud, and send it.' }
          ] },
          practice: { task: 'Take something you wrote this week and edit it in three passes: structure, sentences, then names-numbers-dates. Read the final version aloud.', tips: ['Never edit and write in the same pass; finish the draft first.', 'Print it or change the font — new shapes reveal old mistakes.', 'The last pass is facts only: names, numbers, dates, attachments.'] },
          takeaway: 'Structure, sentences, facts — three calm passes turn a draft into finished writing.'
        }
      ]
    }
  ]
};
