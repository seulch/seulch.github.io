// The crew's operating money stays separate from the family's jeonse deposit.
export const chapters = [
  {
    title: 'Half a Flight',
    reward: 220000,
    intro: [
      ['Mom', 'Joon, tell the movers I can see them. They can come out from behind the truck and eat.'],
      ['Joon', 'Mom? Why are you still at the old place?'],
      ['Mom', 'The money never came. I’m on the landing. Can you bring my little blue stool?'],
      ['Mina', 'I’ll take your next fare. Go see her.']
    ],
    steps: [
      {
        at: 'home', mode: 'foot', inside: true, minigame: 'search',
        action: 'Read the receipt', hint: 'Go inside Joon’s apartment. Find the receipt in the moving papers.',
        lines: [
          ['Mom', 'Put the stool right there. Half a flight is about as far as this knee goes now.'],
          ['Joon', 'Our jeonse deal was simple. We put down ₩180 million instead of paying rent. We get it back when we leave.'],
          ['Mom', 'Read the little box at the bottom.'],
          ['Joon', '“Received in full, in cash.” Friday at three. That’s your signature.'],
          ['Mom', 'At three on Friday I was inside an MRI machine.'],
          ['Mom', 'Mr. Ko downstairs brought that up with the milk. Ask him where he got it.']
        ]
      },
      {
        at: 'shop', mode: 'foot', inside: true,
        action: 'Compare receipts', hint: 'Ask Mr. Ko at the corner store about the envelope.',
        lines: [
          ['Mr. Ko', 'Man in a suit left a whole bag of these. Look, my daughter’s got one too.'],
          ['Joon', 'Same payout number. Even the same minute.'],
          ['Mr. Ko', 'He went off with your foreman. They’re settling up by Exit 11.']
        ]
      },
      {
        at: 'station', mode: 'foot',
        action: 'Talk to the foreman', hint: 'Find the moving crew at Gangnam Station, Exit 11.',
        lines: [
          ['Foreman', 'Director Baek already paid for the truck. He wants the place empty by breakfast.'],
          ['Joon', 'He’s our broker. You work for us.'],
          ['Foreman', 'Then tell him I’m not taking your mother’s door key. Here. This tag was for it.'],
          ['Joon', 'There’s a bank reference on the back.']
        ]
      },
      {
        at: 'bank', mode: 'foot', inside: true, minigame: 'trace',
        action: 'Check the transfer', hint: 'Check the reference in the bank’s overnight ATM lobby.',
        lines: [
          ['Joon', 'It’s a real transfer. For one won.'],
          ['Mom', 'One?'],
          ['Joon', 'Hang on, I’ll count it again.'],
          ['Mina', 'Joon, send me a picture of that key tag. I know that handwriting.']
        ]
      },
      {
        at: 'garage', mode: 'foot', inside: true, join: 'mina',
        action: 'Show Mina the tag', hint: 'Bring the blue key tag to Mina’s garage.',
        lines: [
          ['Mina', 'My handwriting. I cut forty-two of those tags for Baek’s auction office.'],
          ['Joon', 'Since when do you cut house keys?'],
          ['Mina', 'I don’t. I built a display rack in the back of a very expensive sedan. He said they were all empty flats.'],
          ['Joon', 'I know where he can find a very full one.']
        ]
      }
    ],
    outro: [
      ['Mom', 'The new landlord will hold the ground-floor flat until morning. Then it goes to the next family.'],
      ['Joon', 'I promised you no stairs after the operation. I meant it.'],
      ['Mina', 'Pass me my jacket.']
    ]
  },
  {
    title: 'The Key Car',
    reward: 360000,
    intro: [
      ['Mina', 'Baek takes the car to private showings. One key per property. The buyers point, he gives them a tour.'],
      ['Joon', 'People have been walking through our place?'],
      ['Mina', 'Tonight we take the whole showroom. Let’s find out who’s driving.']
    ],
    steps: [
      {
        at: 'tower', mode: 'foot', inside: true, minigame: 'search',
        action: 'Find the showing list', hint: 'Check the auction office lobby for tonight’s private viewings.',
        lines: [
          ['Joon', 'There’s our kitchen. That’s the rice cooker I fixed with a bicycle spoke.'],
          ['Mina', 'Driver on the sheet is Hyeon. He still sings on his break.'],
          ['Joon', 'Don’t tell me. Room Six?'],
          ['Mina', 'The only room with a key change button that goes low enough.']
        ]
      },
      {
        at: 'karaoke', mode: 'foot', inside: true,
        action: 'Change the driver', hint: 'Find Hyeon in the noraebang and ask him to sit this run out.',
        lines: [
          ['Hyeon', '교대 왔어? Here to take my shift?'],
          ['Joon', 'Depends. Did you know the people in those flats haven’t moved out?'],
          ['Hyeon', '…Take my jacket. Your name’s on the valet slip now.'],
          ['Hyeon', 'Bring the jacket back. My kid sewed the penguin on it.']
        ]
      },
      {
        at: 'parking', take: 'sedan', wanted: 2,
        action: 'Take the key car', hint: 'Enter the marked auction sedan in the valet lot.',
        lines: [
          ['Mina', 'There it is. Blue tags, two rows deep.'],
          ['Joon', 'Valet’s waving us through.'],
          ['Mina', 'Man behind him is pointing at us and shouting into a phone. Different sort of wave.']
        ]
      },
      {
        at: 'garage', mode: 'car', keep: true, clean: true,
        action: 'Park behind the lift', hint: 'Lose the pursuit and bring the auction sedan to Mina’s garage.',
        lines: [
          ['Mina', 'There’s a case under the rack. Baek added that after I gave him the car.'],
          ['Joon', 'Take it inside. I’ll pull the shutter.']
        ]
      },
      {
        at: 'garage', mode: 'foot', inside: true, minigame: 'safe',
        action: 'Open the sample case', hint: 'Leave the sedan and open the case inside the garage.',
        lines: [
          ['Joon', 'Forty-two keys. This one has white paint on it. Mom painted right over the lock last spring.'],
          ['Mina', 'The paper under each key says the tenant got their money back.'],
          ['Joon', 'All signed off by an accountant. Lee Tae.'],
          ['Mina', 'Your Tae? The one who brings his own egg to the ramen shop?']
        ]
      }
    ],
    outro: [
      ['Joon', 'Tae, I have your paperwork.'],
      ['Tae', 'How many keys?'],
      ['Joon', 'Funny thing to ask before you say hello.'],
      ['Tae', 'Exit 11. Please come in a car.']
    ]
  },
  {
    title: 'An Honest Mistake',
    reward: 280000,
    intro: [
      ['Mina', 'You trust him?'],
      ['Joon', 'When Dad died, Tae came to the funeral hall in his school uniform. Washed dishes for two days.'],
      ['Mina', 'That’s a long way from yes.']
    ],
    steps: [
      {
        at: 'station', mode: 'car', join: 'tae',
        action: 'Pick up Tae', hint: 'Pull up in a car at Exit 11 for Tae.',
        lines: [
          ['Tae', 'Can we go somewhere I can see who’s coming?'],
          ['Mina', 'You can see very clearly from the hood.'],
          ['Joon', 'Get in. We’ll walk by the tombs at Seolleung.']
        ]
      },
      {
        at: 'park', mode: 'foot',
        action: 'Get a straight answer', hint: 'Get out at Seolleung and hear Tae out by the park wall.',
        lines: [
          ['Joon', 'The initials on those payments. Yours?'],
          ['Tae', 'Yes. Baek said he could release one deposit early. My sister Yeri’s. If I signed the batch.'],
          ['Joon', 'You knew my mother was on that list.'],
          ['Tae', 'I knew everyone on it.'],
          ['Tae', 'The receipts were already signed when they came to me. If one person can prove they weren’t there…']
        ]
      },
      {
        at: 'clinic', mode: 'foot', inside: true,
        action: 'Collect the visit slip', hint: 'Collect the time slip Mom left for you at the clinic desk.',
        lines: [
          ['Mom', 'I asked them to put the start and finish times on it. I was in there forty minutes.'],
          ['Joon', 'Weren’t you scared?'],
          ['Mom', 'I counted the knocks. Listen, did you notice that little hook on my signature?'],
          ['Mom', 'I signed like that once. When the pen snagged on our first lease.']
        ]
      },
      {
        at: 'print', mode: 'foot', inside: true, minigame: 'trace',
        action: 'Overlay the signatures', hint: 'Compare the lease and receipt at the all-night print shop.',
        lines: [
          ['Mina', 'Same hook. Same speck of red pepper underneath it.'],
          ['Joon', 'We signed the lease over a pot of stew.'],
          ['Tae', 'He lifted the whole strip. We need to match each key to the person who signed the original.']
        ]
      },
      {
        at: 'cafe', mode: 'foot', inside: true, minigame: 'search',
        action: 'Rebuild the tenant list', hint: 'Spread the slips out on the café’s long table. Match all 42 names.',
        lines: [
          ['Tae', 'Forty-one households plus Yeri. I can give you the addresses.'],
          ['Joon', 'And I can give you a pen. Put what you just told me in writing.'],
          ['Tae', 'Do you want me to leave after?'],
          ['Joon', 'I want you to stay and read it to them.']
        ]
      }
    ],
    outro: [
      ['Mom', 'I’ve been on the phone. Nobody wants to meet where the building manager can see.'],
      ['Mina', 'Tell them Room Six. The microphones work, the camera doesn’t.'],
      ['Joon', 'We’ll need more chairs.']
    ]
  },
  {
    title: 'Room Six',
    reward: 400000,
    intro: [
      ['Ms. Im', 'Im here, night desk. Your mother called our studio six times.'],
      ['Joon', 'She was being polite. At seven she usually comes in person.'],
      ['Ms. Im', 'Get me the people behind those receipts. Only the ones who want to go on record.']
    ],
    steps: [
      {
        at: 'home', mode: 'foot', inside: true,
        action: 'Ask Mom to go first', hint: 'Go upstairs and ask Mom to record the first statement.',
        lines: [
          ['Mom', 'I’m Kim Sun-ja. They say I collected my deposit in cash. I’d like to know what size bag I brought.'],
          ['Joon', 'Mom, you can start again.'],
          ['Mom', 'That was my good take. Pick up the stool.']
        ]
      },
      {
        at: 'shop', mode: 'foot', inside: true,
        action: 'Open the phone tree', hint: 'Use Mr. Ko’s delivery list to reach the last few tenants.',
        lines: [
          ['Mr. Ko', 'Mrs. Kwon won’t come. Says her son thinks she’s bad with money.'],
          ['Mom', 'Give me the phone.'],
          ['Mom', '언니, 나야. It’s me. You still got my big soup pot? Good. Bring it. We’ve got a crowd.']
        ]
      },
      {
        at: 'karaoke', mode: 'foot', inside: true, minigame: 'circuit',
        action: 'Set the recording level', hint: 'Get the room mic into the clear band and record the tenants.',
        lines: [
          ['Mr. Ko', 'First time I’ve seen karaoke lyrics reflected in a pot of fish cake soup.'],
          ['Tae', 'My name is Lee Tae. I certified the payments. I never saw any cash.'],
          ['Mrs. Kwon', 'Then move over, young man. I’m going to sit next to you and we’re going to name every one.'],
          ['Mina', 'The studio runner just left with the recording. She’s heading for the station.']
        ]
      },
      {
        at: 'station', mode: 'foot', ambush: 2, wanted: 1,
        action: 'Recover the recorder', hint: 'Baek’s men cornered the runner at Exit 11. Clear them out on foot.',
        lines: [
          ['Runner', 'They took my bag. I kept the recorder up my sleeve.'],
          ['Joon', 'Are you hurt?'],
          ['Runner', 'Only when I laugh. Please don’t let that man sing again. Get this to Im.']
        ]
      },
      {
        at: 'news', mode: 'foot', inside: true, clean: true,
        action: 'Deliver the statements', hint: 'Lose the heat before taking the recording inside the studio.',
        lines: [
          ['Ms. Im', 'I hear forty-one tenants and one accountant. Baek will say the accountant pocketed the money.'],
          ['Tae', 'The bound closing book shows who actually got paid. Every sale is in there. Red leather, brass corners.'],
          ['Ms. Im', 'Look at our live feed. See what’s under the auctioneer’s elbow?']
        ]
      }
    ],
    outro: [
      ['Mina', 'Baek’s running a charity gala tonight. “A Roof for Every Family.”'],
      ['Mom', 'Ask if they’re giving ours back.']
    ]
  },
  {
    title: 'One Careful Owner',
    reward: 650000,
    intro: [
      ['Mina', 'I know the woman on that stage. Ara. I built her little coupe from a shell.'],
      ['Joon', 'Could she get us onto the gala driver list?'],
      ['Mina', 'She’s leaving me voice messages at a rate of three a minute. Let’s find out.']
    ],
    steps: [
      {
        at: 'club', mode: 'foot', inside: true,
        action: 'Hear Ara’s offer', hint: 'Meet Ara backstage at the club during her break.',
        lines: [
          ['Ara', 'I lent Baek my car for a charity photo. He put it in the auction.'],
          ['Mina', 'The little coupe? Your dad’s?'],
          ['Ara', 'Bring it back before he sells it. I’ll pay your shop bill and put you on my driver team.']
        ]
      },
      {
        at: 'hotel', mode: 'foot', inside: true, minigame: 'search',
        action: 'Identify Ara’s car', hint: 'Find Ara’s coupe in the hotel’s preview catalogue.',
        lines: [
          ['Mina', '“One careful owner.” Her dad drove it into a swimming pool.'],
          ['Ara', 'It was a fountain.'],
          ['Mina', 'There. Lot 19. They’ve put it in the valet lot.']
        ]
      },
      {
        at: 'parking', take: 'tuner', wanted: 2,
        action: 'Reclaim the coupe', hint: 'Get into the marked tuner at the valet lot.',
        lines: [
          ['Ara', 'My camera crew’s outside COEX. Get my car in their shot while I’m still on air.'],
          ['Joon', 'What do you want me to do when I get there?'],
          ['Ara', 'Smile. You’re about to become a very public disagreement.']
        ]
      },
      {
        at: 'coex', mode: 'car', keep: true, seconds: 205,
        action: 'Hit the live cue', hint: 'Drive Ara’s coupe to the COEX cameras before the segment ends.',
        lines: [
          ['Ara', 'There’s my car, everyone. And for the record, I’m keeping it.'],
          ['Mina', 'Baek just swallowed half a microphone.'],
          ['Ara', 'Get her back to the garage in one piece. The car too.']
        ]
      },
      {
        at: 'garage', mode: 'car', keep: true, clean: true,
        action: 'Hand back the coupe', hint: 'Shake the pursuit and return Ara’s coupe to the garage.',
        lines: [
          ['Ara', 'Your names are on the list. All three of you. The badges are real. Please try to look employable.'],
          ['Tae', 'I have a tie.'],
          ['Mina', 'You have soup on a tie.']
        ]
      }
    ],
    outro: [
      ['Ara', 'They’ll put the red book in a metal case as soon as the last bid closes.'],
      ['Joon', 'Where does the case go?'],
      ['Ara', 'Same place all the expensive things go. Out the back.']
    ]
  },
  {
    title: 'Please Give Generously',
    reward: 900000,
    intro: [
      ['Joon', 'I’ll drive. Mina, find the case. Tae, make sure we get the right book.'],
      ['Tae', 'I was going to ask if I could wait outside.'],
      ['Mina', 'Sure. We’ll all wait outside when we’re finished.']
    ],
    steps: [
      {
        at: 'parking', mode: 'car',
        action: 'Report for valet duty', hint: 'Arrive by car and check in with Ara’s valet team.',
        lines: [
          ['Hyeon', 'That’s still my jacket.'],
          ['Joon', 'It’s having a big night.'],
          ['Hyeon', 'Tonight the hotel’s using pictures on the claim tickets. People kept taking the wrong black sedan.']
        ]
      },
      {
        at: 'hotel', mode: 'foot', inside: true, minigame: 'trace',
        action: 'Match the claim ticket', hint: 'Match the symbols on the case ticket at the hotel gala.',
        lines: [
          ['Tae', 'That’s our seal. Brass corners. He just closed the lid on it.'],
          ['Baek', 'Everyone raise a glass to the families who made this evening possible.'],
          ['Joon', 'I can think of forty-two.'],
          ['Mina', 'The case is with the stage freight for COEX. I’m losing it in the crowd.']
        ]
      },
      {
        at: 'coex', mode: 'foot', minigame: 'circuit',
        action: 'Catch the camera cue', hint: 'Time the replay on Ara’s monitor outside COEX. Follow the case.',
        lines: [
          ['Ara', 'There. In the mirror behind my drummer.'],
          ['Mina', 'Red handle, two straps. They’re carrying it down to the loading bay.'],
          ['Joon', 'I count three men.'],
          ['Tae', 'So do I. I counted twice.']
        ]
      },
      {
        at: 'loading', mode: 'foot', ambush: 3,
        action: 'Secure the case', hint: 'Face the security team on foot at the COEX loading bay.',
        lines: [
          ['Mina', 'Got it. Why is it bolted to a trolley?'],
          ['Joon', 'Take the trolley.'],
          ['Tae', 'Take the van. I can’t run with a trolley.']
        ]
      },
      {
        at: 'loading', take: 'van', wanted: 3,
        action: 'Take the freight van', hint: 'Get into the marked van at the loading bay with the case.',
        lines: [
          ['Mina', 'Back doors shut. Everybody in.'],
          ['Tae', 'Joon, that is a remarkable number of lights behind us.']
        ]
      },
      {
        at: 'garage', mode: 'car', keep: true, clean: true,
        action: 'Unload the case', hint: 'Lose the tail. Get the freight van and the case to the garage.',
        lines: [
          ['Mina', 'No one followed. Hold this end.'],
          ['Tae', 'Can I have a minute before we open it?'],
          ['Joon', 'You can have the time it takes me to put the kettle on.']
        ]
      }
    ],
    outro: [
      ['Tae', 'I used to think if I could just see those numbers again I could fix them.'],
      ['Joon', 'Kettle’s boiling.']
    ]
  },
  {
    title: 'The Missing Page',
    reward: 520000,
    intro: [
      ['Mina', 'Two coffees. One hot water for the gentleman currently the color of the fridge.'],
      ['Tae', 'I’ll be fine.'],
      ['Joon', 'Keep your cup off the book.']
    ],
    steps: [
      {
        at: 'garage', mode: 'foot', inside: true, minigame: 'safe',
        action: 'Open the red case', hint: 'Go into the garage and open the case from the gala.',
        lines: [
          ['Tae', 'Every address. Every sale. My signature on every settlement.'],
          ['Mina', 'Where’s Baek’s?'],
          ['Tae', 'There’s supposed to be a foldout at the back. Who authorized it, where the money went. It’s been cut out.'],
          ['Joon', 'Yeri’s calling me. Why does your sister have my number?'],
          ['Tae', 'She used to have your picture in her pencil case. Please don’t tell her I told you.']
        ]
      },
      {
        at: 'shop', mode: 'foot', inside: true,
        action: 'Meet Yeri', hint: 'Meet Tae’s sister by the hot drinks at the corner store.',
        lines: [
          ['Yeri', 'Oppa, you made a deal for me? What did he tell you?'],
          ['Tae', 'That you had your deposit back. I got a picture of the receipt.'],
          ['Yeri', 'I’ve been sleeping at the print shop for eleven nights.'],
          ['Tae', 'But I called you every night. You told me you were home.'],
          ['Yeri', 'I know what I told you. Let me see that spine. I bound these books all summer.']
        ]
      },
      {
        at: 'print', mode: 'foot', inside: true, minigame: 'search',
        action: 'Find the binding order', hint: 'Find the red book’s original order at Sori Print.',
        lines: [
          ['Yeri', 'See the extra crease? Someone paid for a pocket in the back cover.'],
          ['Joon', 'There’s a slip inside. “Original retained for collection.” Signed by Oh Eun-hee.'],
          ['Tae', 'Ms. Oh runs Baek’s counting room. She taught me to balance a ledger.'],
          ['Yeri', 'I just called her. She’s by the park. Someone followed her from work.']
        ]
      },
      {
        at: 'park', mode: 'foot', ambush: 2, wanted: 2,
        action: 'Reach Ms. Oh', hint: 'Get Baek’s security away from the clerk at Seolleung Park.',
        lines: [
          ['Ms. Oh', 'Tae. You look dreadful.'],
          ['Tae', 'You told me the tenants had been paid.'],
          ['Ms. Oh', 'I told myself the same thing. Then they made me put your name on a police report.'],
          ['Joon', 'Tell the woman at the studio what you just told us. I’ll drive.']
        ]
      },
      {
        at: 'news', mode: 'car', clean: true,
        action: 'Escort the witness', hint: 'Lose your pursuers and drive Ms. Oh to Han River News.',
        lines: [
          ['Ms. Oh', 'He has to keep that signed page. It’s his authority to collect the proceeds of all forty-two sales.'],
          ['Mina', 'Then he’s going to want the book back.'],
          ['Ms. Oh', 'He’ll want a little more than that. Ask him about the last deposit.']
        ]
      }
    ],
    outro: [
      ['Baek', 'Mr. Han. I’ve been meaning to thank you for getting my guests home safely all these years.'],
      ['Joon', 'You never once remembered my name.'],
      ['Baek', 'I know your mother’s too.']
    ]
  },
  {
    title: 'Paid in Full',
    reward: 1000000,
    intro: [
      ['Baek', 'There’s enough in the settlement account for one family. Yours, if you bring me my book.'],
      ['Joon', 'And tomorrow you show forty-one more people the same balance?'],
      ['Baek', 'I’m at the hotel. Come hear the rest before you make a very expensive joke.']
    ],
    steps: [
      {
        at: 'news', mode: 'foot', inside: true,
        action: 'Take Ms. Oh’s statement', hint: 'Join Ms. Oh and the reporter inside the studio.',
        lines: [
          ['Ms. Oh', 'I put the signed foldout in the private counting room myself. The matching seals run across the cut.'],
          ['Ms. Im', 'Get me both halves. I can put his orders and the bank destinations on the morning broadcast.'],
          ['Tae', 'He moved offices last week. Which room?'],
          ['Ms. Oh', 'Check my dispatch book at the tower. My daughter’s drawings are all over the front.']
        ]
      },
      {
        at: 'tower', mode: 'foot', inside: true, minigame: 'trace',
        action: 'Match the dispatch marks', hint: 'Match the seal marks in Ms. Oh’s dispatch book at the tower.',
        lines: [
          ['Joon', 'Three pink rabbits and one with what looks like a mortgage. Found it.'],
          ['Mina', 'Private vault, across from the plaza. You keep Baek talking. I’ll find us a ride out.'],
          ['Tae', 'I’m coming into the room with you, Joon. I’d like him to say it to my face.']
        ]
      },
      {
        at: 'hotel', mode: 'foot', inside: true,
        action: 'Hear Baek’s terms', hint: 'Go into the Seorin Hotel with Tae and get Baek’s full offer.',
        lines: [
          ['Baek', 'I get the original book. You tell the cameras you saw your mother take the money on Friday.'],
          ['Joon', 'She was in the clinic.'],
          ['Baek', 'And Mr. Lee here talked you into a false accusation. He’s already confessed to the paperwork.'],
          ['Tae', 'If that gets her the flat, Joon, you can say it.'],
          ['Joon', 'Give us until sunrise.']
        ]
      },
      {
        at: 'vault', mode: 'foot', inside: true, ambush: 4, minigame: 'safe',
        action: 'Recover the signed page', hint: 'Defeat the guards outside the vault, then open the safe inside.',
        lines: [
          ['Tae', 'Here. The torn edge fits.'],
          ['Joon', '“Transfer all proceeds to the director’s personal account.” His seal goes right across both pages.'],
          ['Mina', 'The vault team just called for backup. Executive sedan at the plaza. Move.']
        ]
      },
      {
        at: 'coex', take: 'sedan', wanted: 4, seconds: 135,
        action: 'Take the getaway car', hint: 'Get into the marked sedan at COEX before security closes in.',
        lines: [
          ['Tae', 'I know this car. It’s Baek’s.'],
          ['Mina', 'He owes me for two tires and a headlight. Try to bring those parts home.']
        ]
      },
      {
        at: 'garage', mode: 'car', keep: true, clean: true,
        action: 'Bring the book home', hint: 'Lose the pursuit and get the sedan back to Mina’s garage.',
        lines: [
          ['Mina', 'Everybody breathe. Count your fingers.'],
          ['Tae', 'Ten.'],
          ['Mina', 'You counted his.']
        ]
      }
    ],
    outro: [
      ['Baek', 'You could’ve asked for the keys, Mr. Han.'],
      ['Joon', 'You could’ve asked us for ours.'],
      ['Baek', 'Tancheon. Bring both originals. Bring the news crew. I want your answer on camera.']
    ]
  },
  {
    title: 'Last Deposit',
    reward: 300000,
    intro: [
      ['Mina', 'I can take you to the river.'],
      ['Joon', 'I’m going home first. I’ve spent all night deciding what my mother wants.'],
      ['Joon', 'I should probably ask her.']
    ],
    steps: [
      {
        at: 'home', mode: 'foot', inside: true,
        action: 'Tell Mom the price', hint: 'Tell Mom what Baek wants in return for the new apartment.',
        lines: [
          ['Mom', 'You want me to say I don’t mind these stairs.'],
          ['Joon', 'Do you?'],
          ['Mom', 'I hate them. I plan my whole day so I only have to come up once.'],
          ['Mom', 'The new place has a bakery next door. At five in the morning the whole bedroom smells like bread.'],
          ['Joon', 'So I take the money?'],
          ['Mom', 'I can tell you what it costs me. You’re the one who’d have to say it about your friend.']
        ]
      },
      {
        at: 'station', mode: 'foot',
        action: 'Return Hyeon’s jacket', hint: 'Hyeon has Baek’s settlement slip. Meet him at Exit 11.',
        lines: [
          ['Hyeon', 'He sent me with this. It’s a payment order for your mother. Check it before you agree to anything.'],
          ['Joon', 'Here’s your jacket. Had a little trouble with the sleeve.'],
          ['Hyeon', 'Penguin’s still there. We’re square.'],
          ['Tae', 'Joon, the amount on that slip is wrong.']
        ]
      },
      {
        at: 'bank', mode: 'foot', inside: true, minigame: 'search',
        action: 'Verify the last deposit', hint: 'Check the pending payment against the first bank slip.',
        lines: [
          ['Joon', '₩179,999,999.'],
          ['Mina', 'He deducted the one won.'],
          ['Tae', 'The money’s really there. He can release it at the river. Once he sees the book on air, he’ll cancel it.'],
          ['Ms. Im', 'The first bulletin’s coming up. Pick me up outside the studio if you want me there.']
        ]
      },
      {
        at: 'news', mode: 'car', seconds: 260,
        action: 'Pick up the reporter', hint: 'Get a car to Han River News before the morning bulletin.',
        lines: [
          ['Ms. Im', 'If you give me the book, we show the signed page live. All forty-two families can point to the same order.'],
          ['Joon', 'When do they get their money?'],
          ['Ms. Im', 'I don’t know. I won’t promise them a date to get a story.'],
          ['Tae', 'I’ll stand next to you either way.']
        ]
      },
      {
        at: 'river', mode: 'foot', clean: true, finale: true,
        action: 'Decide on air', hint: 'Meet Baek on foot at the Tancheon overlook. Make the call.',
        lines: [
          ['Baek', 'Give me the book and name your accountant. Your mother gets her money before that bus crosses the bridge.'],
          ['Ms. Im', 'Or put both pages in front of my camera. Once we’re live, they stay live.'],
          ['Joon', 'I can hear the first train.'],
          ['Ms. Im', '셋, 둘, 하나. Three, two, one.']
        ]
      }
    ],
    outro: []
  }
];

export const endings = {
  cash: [
    ['Joon', 'I saw my mother receive the payment on Friday. Lee Tae told me to say we never got it.'],
    ['Tae', '…'],
    ['Baek', 'Thank you. I’ll take the book.'],
    ['Mom', 'Joon? My phone just made that little bird sound. Is it really all here?'],
    ['Joon', 'All of it. Give the new landlord the balance. I’ll bring the truck.'],
    ['Ms. Im', 'The other families are still in Room Six. They’re asking me what happened.'],
    ['Joon', 'Tell them I’ll come explain.'],
    ['Tae', 'Go help your mother. I know the way back.'],
    ['Mom', 'The bakery’s open. I bought three red bean buns. Is Tae coming?'],
    ['Joon', 'Save his.'],
    ['Mom', 'What do I do with this little blue stool?'],
    ['Joon', 'Put it by the front door. In case somebody comes to sit a while.']
  ],
  proof: [
    ['Joon', 'My name is Han Joon. This is my mother’s receipt. This is where her money went.'],
    ['Tae', 'I signed the false settlements. All forty-two. Follow the line across the fold and you’ll see who gave the order.'],
    ['Ms. Im', 'Stay on that seal. Let everyone at home read the name.'],
    ['Baek', 'Your transfer is canceled, Mr. Han.'],
    ['Joon', 'Did you get that too?'],
    ['Ms. Im', 'Every word.'],
    ['Mom', 'The ground-floor place went to the next family. The movers are bringing the boxes back up.'],
    ['Joon', 'I’m sorry, Mom.'],
    ['Mom', 'So am I. Come home. There’s something on the stairs you should see.'],
    ['Mina', 'Mrs. Kwon brought a chair. Mr. Ko found two more. There’s one on every landing now.'],
    ['Joon', 'Who put a second stool next to the blue one?'],
    ['Mom', 'I did. Sit down, son. You’ve been up all night.']
  ]
};
