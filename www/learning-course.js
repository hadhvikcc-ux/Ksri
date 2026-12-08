/* Ksri — structured English course (local only, works offline).
   Rendered by the Learning hub in app.js (openLearningHub).
   Four stages, elementary to mastery, five lessons each. Every
   lesson has six key phrases, a short practice dialogue and one
   takeaway. Progress lives in localStorage under
   ksri_learning_progress — a map of completed lesson ids.
   (Build #84 failed at assembleDebug; this comment re-triggers the build.) */
window.KSRI_LEARNING_COURSE = {
  stages: [
    {
      id: 'elementary', title: 'Stage 1 — Elementary', subtitle: 'Foundations',
      lessons: [
        {
          id: 'greetings-introductions', title: 'Greetings & Introductions',
          intro: 'How to greet people and introduce yourself at work.',
          items: [
            { term: 'Good morning, everyone.', meaning: 'A polite way to open a meeting.', example: 'Good morning, everyone — thank you for joining.' },
            { term: 'Let me introduce myself.', meaning: 'Use this to begin your own introduction.', example: 'Let me introduce myself — I’m Ravi, the new designer.' },
            { term: 'Nice to meet you.', meaning: 'Said when meeting someone for the first time.', example: 'Nice to meet you — I’ve heard a lot about your team.' },
            { term: 'I’m from the marketing team.', meaning: 'Saying which team you belong to.', example: 'I’m from the marketing team, based in Hyderabad.' },
            { term: 'How do you do?', meaning: 'A formal greeting, answered the same way.', example: 'How do you do? — How do you do?' },
            { term: 'Please call me Ravi.', meaning: 'Telling people to use your first name.', example: 'Please call me Ravi — no need for Mr Sharma.' }
          ],
          dialogue: { title: 'Meeting a new colleague', scene: 'Anita welcomes Vikram on his first day.',
            lines: [
              { who: 'Anita', text: 'Good morning — I’m Anita, the project manager.' },
              { who: 'Vikram', text: 'Nice to meet you, Anita. I’m Vikram, the new developer.' },
              { who: 'Anita', text: 'Welcome aboard, Vikram. Let me introduce you to the team.' },
              { who: 'Vikram', text: 'Thank you. I’m from the backend team in the Hyderabad office.' },
              { who: 'Anita', text: 'Great — you’ll be working closely with Meera. Shall I take you to her desk?' },
              { who: 'Vikram', text: 'That would be lovely, thank you.' }
            ] },
          takeaway: 'Greet first, say your name and team, and keep it short — people remember warmth, not job titles.'
        },
        {
          id: 'everyday-phrases', title: 'Everyday Phrases',
          intro: 'The small phrases that keep work conversations smooth.',
          items: [
            { term: 'Excuse me, could you help me?', meaning: 'A polite way to ask for help.', example: 'Excuse me, could you help me find the meeting room?' },
            { term: 'Thank you for your time.', meaning: 'Said at the end of a meeting.', example: 'Thank you for your time — I’ll send the notes today.' },
            { term: 'No worries.', meaning: 'A friendly way to say “it is fine”.', example: 'Sorry I’m late. — No worries, we just started.' },
            { term: 'Could you repeat that, please?', meaning: 'Asking someone to say it again.', example: 'Could you repeat that, please? The line broke up.' },
            { term: 'Let me check and get back to you.', meaning: 'You will find the answer later.', example: 'Let me check the figures and get back to you.' },
            { term: 'See you tomorrow.', meaning: 'A friendly goodbye at work.', example: 'The report is sent — see you tomorrow.' }
          ],
          dialogue: { title: 'A quick favour', scene: 'Arjun asks Meera for help with the printer.',
            lines: [
              { who: 'Arjun', text: 'Excuse me, could you help me with the printer?' },
              { who: 'Meera', text: 'Of course — it needs paper in the top tray.' },
              { who: 'Arjun', text: 'Thank you. Could you repeat that, please? Which tray?' },
              { who: 'Meera', text: 'The top one. Here — I’ll show you.' },
              { who: 'Arjun', text: 'Got it. Thank you for your time!' },
              { who: 'Meera', text: 'No worries. See you at lunch?' }
            ] },
          takeaway: 'Polite phrases cost nothing and buy goodwill — use them every day.'
        },
        {
          id: 'basic-meeting-language', title: 'Basic Meeting Language',
          intro: 'The phrases you need to follow and join a meeting.',
          items: [
            { term: 'Shall we begin?', meaning: 'Asking if everyone is ready to start.', example: 'Shall we begin? We have a lot to cover.' },
            { term: 'Could you speak a little slower, please?', meaning: 'Asking someone to slow down.', example: 'Could you speak a little slower, please? I’m taking notes.' },
            { term: 'Sorry, I didn’t catch that.', meaning: 'You did not hear or understand.', example: 'Sorry, I didn’t catch that — could you say it again?' },
            { term: 'What do you think?', meaning: 'Asking for someone’s opinion.', example: 'What do you think about the new timeline?' },
            { term: 'Let’s move on to the next point.', meaning: 'Time to change topic.', example: 'Let’s move on to the next point — the budget.' },
            { term: 'Any questions before we wrap up?', meaning: 'Asking if anyone needs clarity.', example: 'Any questions before we wrap up?' }
          ],
          dialogue: { title: 'Following a meeting', scene: 'Priya runs a short planning meeting.',
            lines: [
              { who: 'Priya', text: 'Shall we begin? Today we plan the launch.' },
              { who: 'Arjun', text: 'Sorry, I didn’t catch that — which launch?' },
              { who: 'Priya', text: 'The app launch, on the 20th. What do you think of the date?' },
              { who: 'Meera', text: 'It works for me, but design needs two more days.' },
              { who: 'Priya', text: 'Noted. Let’s move on to the next point — the budget.' },
              { who: 'Rahul', text: 'Any questions before we wrap up? No? Thank you, everyone.' }
            ] },
          takeaway: 'In meetings, the most useful phrases are the ones that ask, clarify and move things forward.'
        },
        {
          id: 'time-scheduling', title: 'Time & Scheduling',
          intro: 'How to talk about dates, times and deadlines.',
          items: [
            { term: 'Are you free on Thursday?', meaning: 'Asking if someone is available.', example: 'Are you free on Thursday for a quick call?' },
            { term: 'Let’s schedule it for 3 pm.', meaning: 'Fixing a time.', example: 'Let’s schedule it for 3 pm — I’ll send the invite.' },
            { term: 'The deadline is Friday.', meaning: 'The last day something is due.', example: 'The deadline is Friday, so please send your part by Thursday.' },
            { term: 'Could we move it to next week?', meaning: 'Asking to change the time.', example: 'Could we move it to next week? I’m travelling on Monday.' },
            { term: 'I’ll be five minutes late.', meaning: 'Warning that you are delayed.', example: 'I’ll be five minutes late — please start without me.' },
            { term: 'Does that work for you?', meaning: 'Checking if a time suits someone.', example: 'Tuesday at 11 — does that work for you?' }
          ],
          dialogue: { title: 'Fixing a review meeting', scene: 'Sara and David agree a time for the review.',
            lines: [
              { who: 'Sara', text: 'Are you free on Thursday for the review?' },
              { who: 'David', text: 'Thursday works. Let’s schedule it for 3 pm?' },
              { who: 'Sara', text: 'Done. The deadline for your slides is Wednesday, though.' },
              { who: 'David', text: 'Could we move it to Friday? I’m travelling on Thursday.' },
              { who: 'Sara', text: 'Friday at 11, then — does that work for you?' },
              { who: 'David', text: 'Perfect. I’ll send the slides by Thursday evening.' }
            ] },
          takeaway: 'Always confirm the day, the time and the deadline — and say so in writing.'
        },
        {
          id: 'asking-for-help', title: 'Asking for Help',
          intro: 'How to ask for help without sounding unsure.',
          items: [
            { term: 'Could you give me a hand with this?', meaning: 'Asking for help with a task.', example: 'Could you give me a hand with this report?' },
            { term: 'I’m stuck on this part.', meaning: 'Saying you cannot move forward.', example: 'I’m stuck on this part — the formula won’t work.' },
            { term: 'Would you mind showing me how?', meaning: 'Asking someone to teach you.', example: 'Would you mind showing me how to run the report?' },
            { term: 'I could use your advice.', meaning: 'Asking for guidance.', example: 'I could use your advice on the client email.' },
            { term: 'No rush — whenever you have time.', meaning: 'Saying there is no hurry.', example: 'No rush — whenever you have time, please review it.' },
            { term: 'Thanks a lot — that really helped.', meaning: 'Thanking someone properly.', example: 'Thanks a lot — that really helped me finish on time.' }
          ],
          dialogue: { title: 'Stuck on a spreadsheet', scene: 'Vikram asks Anita for help.',
            lines: [
              { who: 'Vikram', text: 'Could you give me a hand with this spreadsheet?' },
              { who: 'Anita', text: 'Sure — what are you stuck on?' },
              { who: 'Vikram', text: 'The totals won’t add up. Would you mind showing me how?' },
              { who: 'Anita', text: 'Of course. See — this column is text, not numbers.' },
              { who: 'Vikram', text: 'Ah, I see it now. Thanks a lot — that really helped.' },
              { who: 'Anita', text: 'Any time. And no rush on the rest — send it when it’s ready.' }
            ] },
          takeaway: 'Asking for help is a strength — ask early, ask clearly, and thank people properly.'
        }
      ]
    },
    {
      id: 'intermediate', title: 'Stage 2 — Intermediate', subtitle: 'Workplace English',
      lessons: [
        {
          id: 'writing-emails', title: 'Writing Emails',
          intro: 'Clear, polite emails people actually read.',
          items: [
            { term: 'I hope this email finds you well.', meaning: 'A polite email opening.', example: 'I hope this email finds you well. I’m writing about the invoice.' },
            { term: 'Please find attached…', meaning: 'Telling the reader a file is attached.', example: 'Please find attached the updated budget.' },
            { term: 'Could you please confirm…?', meaning: 'Asking for a reply.', example: 'Could you please confirm the meeting time?' },
            { term: 'As discussed…', meaning: 'Referring to an earlier conversation.', example: 'As discussed, the launch moves to the 20th.' },
            { term: 'Looking forward to hearing from you.', meaning: 'A polite email close.', example: 'Looking forward to hearing from you.' },
            { term: 'Best regards,', meaning: 'A standard polite sign-off.', example: 'Best regards, Ravi' }
          ],
          dialogue: { title: 'Checking an email before sending', scene: 'Meera asks Arjun to check her email.',
            lines: [
              { who: 'Meera', text: 'Arjun, could you read this email before I send it?' },
              { who: 'Arjun', text: 'Sure. “I hope this email finds you well” — good opening.' },
              { who: 'Meera', text: 'Then I wrote “Please find attached the proposal.” Is that right?' },
              { who: 'Arjun', text: 'Yes — but add “Could you please confirm the date?” so they reply.' },
              { who: 'Meera', text: 'Good idea. And I’ll close with “Looking forward to hearing from you.”' },
              { who: 'Arjun', text: 'Perfect. Sign off with “Best regards,” and send it.' }
            ] },
          takeaway: 'A good email is short, polite and ends with a clear ask.'
        },
        {
          id: 'phone-calls', title: 'Phone Calls',
          intro: 'How to sound confident on work calls.',
          items: [
            { term: 'This is Ravi from Ksri.', meaning: 'Introducing yourself on the phone.', example: 'Hello, this is Ravi from Ksri.' },
            { term: 'May I speak to Ms Rao, please?', meaning: 'Asking for someone.', example: 'May I speak to Ms Rao, please?' },
            { term: 'Could you hold on a moment, please?', meaning: 'Asking the caller to wait.', example: 'Could you hold on a moment, please? I’ll check.' },
            { term: 'I’m afraid the line is breaking up.', meaning: 'The call quality is poor.', example: 'I’m afraid the line is breaking up — could you repeat that?' },
            { term: 'I’ll call you back in ten minutes.', meaning: 'Saying you will ring again.', example: 'I’ll call you back in ten minutes with the answer.' },
            { term: 'Thanks for calling.', meaning: 'A polite way to end a call.', example: 'Thanks for calling — I’ll email the details today.' }
          ],
          dialogue: { title: 'Calling a client', scene: 'Ravi calls Ms Rao about a delivery.',
            lines: [
              { who: 'Ravi', text: 'Hello, this is Ravi from Ksri. May I speak to Ms Rao, please?' },
              { who: 'Receptionist', text: 'One moment, please. I’ll put you through.' },
              { who: 'Ms Rao', text: 'Hello, Ms Rao speaking.' },
              { who: 'Ravi', text: 'Good morning. I’m calling about the delivery on Friday.' },
              { who: 'Ms Rao', text: 'Could you hold on a moment, please? I’ll check the schedule.' },
              { who: 'Ravi', text: 'Of course. Thanks for calling — I’ll wait.' }
            ] },
          takeaway: 'On the phone, introduce yourself, speak slowly and confirm what was agreed.'
        },
        {
          id: 'small-talk-networking', title: 'Small Talk & Networking',
          intro: 'Friendly conversation that builds work relationships.',
          items: [
            { term: 'How’s your week going?', meaning: 'A friendly opener.', example: 'How’s your week going? Busy?' },
            { term: 'What do you do?', meaning: 'Asking about someone’s job.', example: 'Nice to meet you — what do you do?' },
            { term: 'That’s interesting — tell me more.', meaning: 'Showing interest.', example: 'You work in robotics? That’s interesting — tell me more.' },
            { term: 'We should stay in touch.', meaning: 'Saying you’d like to keep contact.', example: 'Great talking to you — we should stay in touch.' },
            { term: 'Have you been here before?', meaning: 'A natural opener at events.', example: 'Have you been here before, or is this your first time?' },
            { term: 'What brings you here today?', meaning: 'Asking why someone came.', example: 'What brings you here today — the keynote?' }
          ],
          dialogue: { title: 'First chat at a conference', scene: 'Kiran and Lena meet before a keynote.',
            lines: [
              { who: 'Kiran', text: 'Hi, I’m Kiran. What brings you here today?' },
              { who: 'Lena', text: 'The keynote on AI. Have you been here before?' },
              { who: 'Kiran', text: 'First time! What do you do?' },
              { who: 'Lena', text: 'I run product at a fintech. How’s your week going?' },
              { who: 'Kiran', text: 'Busy, but good. That’s interesting — tell me more about your product.' },
              { who: 'Lena', text: 'Happy to — let’s grab coffee after. We should stay in touch.' }
            ] },
          takeaway: 'Small talk is not small — ask questions, listen, and trade one useful detail.'
        },
        {
          id: 'giving-opinions', title: 'Giving Opinions',
          intro: 'How to share your view clearly and politely.',
          items: [
            { term: 'In my opinion…', meaning: 'Stating your view.', example: 'In my opinion, we should test before we launch.' },
            { term: 'I think the best option is…', meaning: 'Recommending a choice.', example: 'I think the best option is to hire one senior engineer.' },
            { term: 'From my experience…', meaning: 'Backing your view with experience.', example: 'From my experience, clients notice speed first.' },
            { term: 'I feel strongly that…', meaning: 'Saying you care about this point.', example: 'I feel strongly that we should not cut the testing time.' },
            { term: 'The way I see it…', meaning: 'Your view of the situation.', example: 'The way I see it, the delay is a chance to improve quality.' },
            { term: 'I’d rather we…', meaning: 'Preferring one option.', example: 'I’d rather we ship late than ship broken.' }
          ],
          dialogue: { title: 'A pricing debate', scene: 'Tom and Lena disagree about the new pricing.',
            lines: [
              { who: 'Tom', text: 'What do you think about the new pricing?' },
              { who: 'Lena', text: 'In my opinion, it’s too low — we look cheap.' },
              { who: 'Tom', text: 'The way I see it, low pricing wins us the first clients.' },
              { who: 'Lena', text: 'From my experience, clients who join on price leave on price.' },
              { who: 'Tom', text: 'Fair point. I feel strongly that we need growth, though.' },
              { who: 'Lena', text: 'Then I’d rather we offer a trial month than cut the price.' }
            ] },
          takeaway: 'Give your opinion with a reason — “I think X because Y” beats “I think X” every time.'
        },
        {
          id: 'agreeing-disagreeing', title: 'Agreeing & Disagreeing',
          intro: 'How to agree warmly and disagree without a fight.',
          items: [
            { term: 'I completely agree.', meaning: 'Full agreement.', example: 'We need more testing. — I completely agree.' },
            { term: 'You have a point, but…', meaning: 'Agreeing partly, then adding a concern.', example: 'You have a point, but the cost worries me.' },
            { term: 'I see it differently.', meaning: 'A gentle disagreement.', example: 'I see it differently — I think the risk is low.' },
            { term: 'I’m not convinced.', meaning: 'You need more proof.', example: 'I’m not convinced the new design will convert better.' },
            { term: 'Let’s find a middle ground.', meaning: 'Suggesting a compromise.', example: 'Let’s find a middle ground — launch in two cities first.' },
            { term: 'Fair enough.', meaning: 'Accepting the other person’s point.', example: 'We can’t afford it yet. — Fair enough, let’s wait.' }
          ],
          dialogue: { title: 'Settling a launch date', scene: 'David, Sara and Tom pick a date.',
            lines: [
              { who: 'David', text: 'I think we should launch in June.' },
              { who: 'Sara', text: 'I completely agree — the market is ready.' },
              { who: 'Tom', text: 'I see it differently — our app still has bugs.' },
              { who: 'Sara', text: 'You have a point, but the bugs are minor.' },
              { who: 'Tom', text: 'I’m not convinced. Let’s find a middle ground — launch in July?' },
              { who: 'David', text: 'Fair enough. July it is, with a full test pass first.' }
            ] },
          takeaway: 'Disagree with the idea, never the person — and always offer a middle ground.'
        }
      ]
    },
    {
      id: 'advanced', title: 'Stage 3 — Advanced', subtitle: 'Business Fluency',
      lessons: [
        {
          id: 'leading-a-meeting', title: 'Leading a Meeting',
          intro: 'How to run a meeting that ends with decisions, not just talk.',
          items: [
            { term: 'Let’s kick things off.', meaning: 'Starting the meeting.', example: 'Let’s kick things off — we have five items today.' },
            { term: 'To keep us on track…', meaning: 'Bringing the discussion back.', example: 'To keep us on track, let’s park that topic for later.' },
            { term: 'Could we hear from everyone?', meaning: 'Inviting quiet people to speak.', example: 'Could we hear from everyone before we decide?' },
            { term: 'Let’s put it to a vote.', meaning: 'Deciding by voting.', example: 'We can’t agree — let’s put it to a vote.' },
            { term: 'To sum up…', meaning: 'Summarising the decisions.', example: 'To sum up: design by Friday, code by Monday.' },
            { term: 'Let’s park that for now.', meaning: 'Postponing a topic.', example: 'That’s a good point — let’s park that for now.' }
          ],
          dialogue: { title: 'Chairing the launch meeting', scene: 'Priya chairs the launch planning meeting.',
            lines: [
              { who: 'Priya', text: 'Let’s kick things off. First item: the launch date.' },
              { who: 'Arjun', text: 'I think the 20th is too soon.' },
              { who: 'Priya', text: 'To keep us on track, let’s park the date and discuss the scope first.' },
              { who: 'Meera', text: 'Could we hear from everyone? Rahul, what do you think?' },
              { who: 'Rahul', text: 'The 20th works if testing starts Monday.' },
              { who: 'Priya', text: 'To sum up: launch on the 20th, testing from Monday. Thank you, all.' }
            ] },
          takeaway: 'A good chair keeps time, invites every voice, and ends with owners and dates.'
        },
        {
          id: 'presenting-with-confidence', title: 'Presenting with Confidence',
          intro: 'How to present so people listen — and remember.',
          items: [
            { term: 'Today, I’ll walk you through…', meaning: 'Opening a presentation.', example: 'Today, I’ll walk you through our results.' },
            { term: 'The key takeaway is…', meaning: 'The main point to remember.', example: 'The key takeaway is: growth is up, costs are flat.' },
            { term: 'As you can see from this slide…', meaning: 'Pointing to data.', example: 'As you can see from this slide, sales doubled.' },
            { term: 'Let me give you an example.', meaning: 'Making a point concrete.', example: 'Let me give you an example from last month.' },
            { term: 'To wrap up…', meaning: 'Closing the presentation.', example: 'To wrap up, we need your approval by Friday.' },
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
          takeaway: 'Present in threes: one story, one number, one ask — then stop talking.'
        },
        {
          id: 'negotiating', title: 'Negotiating',
          intro: 'How to negotiate a deal both sides can accept.',
          items: [
            { term: 'What’s your bottom line?', meaning: 'The lowest price you will accept.', example: 'What’s your bottom line on the annual fee?' },
            { term: 'We can meet you halfway.', meaning: 'Offering a compromise.', example: 'We can meet you halfway on the price.' },
            { term: 'That’s a deal-breaker for us.', meaning: 'A condition you cannot accept.', example: 'No support on weekends is a deal-breaker for us.' },
            { term: 'Let’s look at the bigger picture.', meaning: 'Considering the whole deal.', example: 'Let’s look at the bigger picture — a three-year deal helps us both.' },
            { term: 'If you can do X, we can do Y.', meaning: 'A conditional offer.', example: 'If you can sign this week, we can offer a ten percent discount.' },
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
          takeaway: 'Negotiate on interests, not positions — and never accept the first offer.'
        },
        {
          id: 'difficult-conversations', title: 'Difficult Conversations',
          intro: 'How to say hard things clearly and kindly.',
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
          takeaway: 'Hard conversations work when you open with care, stick to facts, and end with a plan.'
        },
        {
          id: 'idioms-in-context', title: 'Idioms in Context',
          intro: 'How to use idioms naturally in real meetings.',
          items: [
            { term: 'Let’s not reinvent the wheel.', meaning: 'Use what already works.', example: 'Let’s not reinvent the wheel — copy last year’s format.' },
            { term: 'We’re on the same page now.', meaning: 'We agree now.', example: 'After that call, we’re on the same page now.' },
            { term: 'The ball is in their court.', meaning: 'They must act next.', example: 'We sent the contract — the ball is in their court.' },
            { term: 'Don’t put all your eggs in one basket.', meaning: 'Don’t risk everything on one thing.', example: 'Don’t put all your eggs in one basket — keep two vendors.' },
            { term: 'It’s a steep learning curve.', meaning: 'Something is hard to learn at first.', example: 'The new tool has a steep learning curve, but it’s worth it.' },
            { term: 'Let’s get down to business.', meaning: 'Let’s start the real work.', example: 'Coffee’s here — let’s get down to business.' }
          ],
          dialogue: { title: 'Idioms in a team meeting', scene: 'Tom and Lena plan the week.',
            lines: [
              { who: 'Tom', text: 'Shall we start? Let’s get down to business.' },
              { who: 'Lena', text: 'First, the vendor — the ball is in their court since Tuesday.' },
              { who: 'Tom', text: 'And the new tool? It’s a steep learning curve for the team.' },
              { who: 'Lena', text: 'True. But let’s not reinvent the wheel — the old process worked.' },
              { who: 'Tom', text: 'Agreed. And don’t put all your eggs in one basket — keep the old tool too.' },
              { who: 'Lena', text: 'Good call. I think we’re on the same page now.' }
            ] },
          takeaway: 'Use one idiom per meeting, not ten — natural beats impressive.'
        }
      ]
    },
    {
      id: 'mastery', title: 'Stage 4 — Mastery', subtitle: 'Leadership English',
      lessons: [
        {
          id: 'performance-reviews', title: 'Performance Reviews',
          intro: 'How to give feedback that helps people grow.',
          items: [
            { term: 'Your biggest strength is…', meaning: 'Naming what someone does well.', example: 'Your biggest strength is how calmly you handle crises.' },
            { term: 'An area to develop is…', meaning: 'A polite way to name a weakness.', example: 'An area to develop is delegating — you do too much alone.' },
            { term: 'Let’s set a clear goal for next quarter.', meaning: 'Agreeing what to improve.', example: 'Let’s set a clear goal for next quarter: lead one project.' },
            { term: 'How do you see your own progress?', meaning: 'Asking for self-assessment.', example: 'How do you see your own progress this year?' },
            { term: 'I want to support your growth.', meaning: 'Saying you will help them develop.', example: 'I want to support your growth — let’s plan your next role.' },
            { term: 'Let’s review this again in three months.', meaning: 'Setting a follow-up.', example: 'Let’s review this again in three months.' }
          ],
          dialogue: { title: 'A yearly review', scene: 'Anita reviews Vikram’s year.',
            lines: [
              { who: 'Anita', text: 'Vikram, how do you see your own progress this year?' },
              { who: 'Vikram', text: 'Good overall — I shipped three features and mentored a new joiner.' },
              { who: 'Anita', text: 'I agree. Your biggest strength is how calmly you handle crises.' },
              { who: 'Vikram', text: 'Thank you. And an area to develop?' },
              { who: 'Anita', text: 'Delegating — you do too much alone. Let’s set a clear goal: lead one project next quarter.' },
              { who: 'Vikram', text: 'That sounds right. Let’s review this again in three months.' }
            ] },
          takeaway: 'A great review balances praise, one clear growth area, and a goal with a date.'
        },
        {
          id: 'handling-conflict', title: 'Handling Conflict',
          intro: 'How to defuse tension and find a way forward.',
          items: [
            { term: 'Let’s take a step back.', meaning: 'Pause and look at the bigger picture.', example: 'Let’s take a step back — what do we actually disagree on?' },
            { term: 'I hear what you’re saying.', meaning: 'Acknowledging the other person.', example: 'I hear what you’re saying, and I understand the frustration.' },
            { term: 'Let’s focus on the problem, not the person.', meaning: 'Keeping it professional.', example: 'Let’s focus on the problem, not the person — the process failed.' },
            { term: 'Can we find a way forward together?', meaning: 'Inviting a joint solution.', example: 'Can we find a way forward together on the deadline?' },
            { term: 'I take responsibility for my part.', meaning: 'Owning your share.', example: 'I take responsibility for my part — I should have flagged it.' },
            { term: 'Let’s agree on what happens next.', meaning: 'Ending with action.', example: 'Let’s agree on what happens next — and who does what.' }
          ],
          dialogue: { title: 'A slipped launch', scene: 'David confronts Sara about a missed update.',
            lines: [
              { who: 'David', text: 'Sara, the launch slipped and nobody told me.' },
              { who: 'Sara', text: 'I hear what you’re saying — and you’re right to be upset.' },
              { who: 'David', text: 'The team knew on Tuesday.' },
              { who: 'Sara', text: 'I take responsibility for my part — I should have flagged it.' },
              { who: 'David', text: 'Let’s focus on the problem, not the person. What do we do now?' },
              { who: 'Sara', text: 'Can we find a way forward together? Let’s agree on what happens next.' }
            ] },
          takeaway: 'In conflict, listen first, own your part, and end with a shared next step.'
        },
        {
          id: 'cross-cultural-etiquette', title: 'Cross-Cultural Etiquette',
          intro: 'How to work well with people from different cultures.',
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
          takeaway: 'When cultures differ, ask before you act — curiosity is the best etiquette.'
        },
        {
          id: 'pitching-ideas', title: 'Pitching Ideas',
          intro: 'How to pitch an idea so people say yes.',
          items: [
            { term: 'The problem we’re solving is…', meaning: 'Starting with the problem.', example: 'The problem we’re solving is slow onboarding.' },
            { term: 'Here’s what I’m proposing…', meaning: 'Stating the idea clearly.', example: 'Here’s what I’m proposing: a one-day onboarding sprint.' },
            { term: 'The benefit for you is…', meaning: 'Saying what’s in it for them.', example: 'The benefit for you is half the support tickets.' },
            { term: 'What would it take to try it?', meaning: 'Asking for a small first step.', example: 'What would it take to try it with one team?' },
            { term: 'The risk of doing nothing is…', meaning: 'Showing the cost of waiting.', example: 'The risk of doing nothing is losing the client.' },
            { term: 'Let’s pilot it for a month.', meaning: 'Suggesting a trial.', example: 'Let’s pilot it for a month and measure the results.' }
          ],
          dialogue: { title: 'Pitching faster onboarding', scene: 'Ravi pitches Priya on a one-day setup.',
            lines: [
              { who: 'Ravi', text: 'The problem we’re solving is slow onboarding — new users quit on day one.' },
              { who: 'Priya', text: 'Here’s what I’m proposing: a one-day guided setup.' },
              { who: 'Ravi', text: 'The benefit for you is half the support tickets.' },
              { who: 'Priya', text: 'What would it take to try it?' },
              { who: 'Ravi', text: 'One engineer for two weeks. The risk of doing nothing is losing the client.' },
              { who: 'Priya', text: 'Let’s pilot it for a month — and measure the results.' }
            ] },
          takeaway: 'Pitch in this order: problem, proposal, benefit, small ask — then stop.'
        },
        {
          id: 'executive-summaries', title: 'Executive Summaries',
          intro: 'How to say in one minute what took a week to do.',
          items: [
            { term: 'In short…', meaning: 'Starting a summary.', example: 'In short, we shipped on time and under budget.' },
            { term: 'The headline number is…', meaning: 'The most important figure.', example: 'The headline number is forty percent growth.' },
            { term: 'What this means is…', meaning: 'Explaining the implication.', example: 'What this means is we can hire two more engineers.' },
            { term: 'The three things to remember are…', meaning: 'Structuring the summary.', example: 'The three things to remember are: growth, cost, hiring.' },
            { term: 'The ask is…', meaning: 'What you need from the listener.', example: 'The ask is approval for the new budget.' },
            { term: 'Happy to go deeper on any of this.', meaning: 'Offering detail after the summary.', example: 'Happy to go deeper on any of this — the full report is attached.' }
          ],
          dialogue: { title: 'One minute for the leadership team', scene: 'Sara and David summarise the quarter.',
            lines: [
              { who: 'Sara', text: 'In short, the quarter was strong.' },
              { who: 'David', text: 'The headline number is forty percent growth.' },
              { who: 'Sara', text: 'What this means is we can hire two more engineers.' },
              { who: 'David', text: 'The three things to remember are: growth, cost, hiring.' },
              { who: 'Sara', text: 'The ask is approval for the new budget.' },
              { who: 'David', text: 'Happy to go deeper on any of this — the full report is attached.' }
            ] },
          takeaway: 'An executive summary is one minute: result, number, meaning, ask — details on request.'
        }
      ]
    }
  ]
};
