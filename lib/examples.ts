const examples: [RegExp, string][] = [
  [/false memor|misinformation effect|memory distortion/i, "Three friends remember a red umbrella at a picnic. After someone describes it as blue, one friend starts picturing blue too. The later detail becomes part of how they remember the day."],
  [/inattentional blindness|selective attention/i, "Maya counts how many times players in white pass a basketball. She gets the count right but misses someone in a costume walking across the court."],
  [/change blindness/i, "During a video call, Leo looks away to grab a pen. A colleague switches their background while he is looking down, and he carries on without noticing."],
  [/spotlight effect/i, "Sam spills coffee on his sleeve and spends the meeting sure everyone noticed. When he mentions it afterward, his coworker asks which sleeve."],
  [/bystander effect|diffusion of responsibility|pluralistic ignorance/i, "A cyclist falls near a crowd. Everyone hesitates, assuming someone else will call for help. When a shopper points to one person and asks them to call, that person acts."],
  [/emotional contagion/i, "Nina arrives at rehearsal feeling tired. Her bandmates are laughing and excited about a new song. A few minutes later, she finds herself smiling and eager to play."],
  [/explanatory depth/i, "Leo feels sure he understands how a zipper works. When his niece asks him to draw what happens inside the slider, he realizes he can describe the result but cannot explain the mechanism."],
  [/source amnesia/i, "Ava remembers that the museum closes early on Fridays. She cannot remember whether she read that on the museum website or heard it from a friend."],
  [/prospective memory/i, "On her way home, Ava plans to buy milk. She remembers the plan only when she sees the grocery store sign."],
  [/retrieval.induced forgetting/i, "A student repeatedly recalls three plants from a studied list. On a later quiz, the other plants from that same list are harder to recall."],
  [/spacing effect|distributed practice/i, "Two friends spend an hour studying the same vocabulary. One studies for the full hour on Sunday. The other spreads the hour over four days and can recall more words on Friday."],
  [/cognitive dissonance/i, "Ben thinks of himself as careful with money, then buys an expensive gadget on impulse. Later he tells himself it will save him time, which makes the purchase feel easier to justify."],
  [/framing effect|loss aversion|prospect theory/i, "A shopper prefers yogurt labeled 90% fat-free to yogurt labeled 10% fat. The numbers describe the same product, but the labels direct attention to different parts of the information."],
  [/choice overload/i, "At a shop with forty kinds of jam, Imani compares so many labels that she leaves empty-handed. At a smaller stall later, she picks one of four jars in a minute."],
  [/mere exposure/i, "Jules barely notices a song the first time it plays at work. After hearing it several times, the tune feels familiar and they start looking forward to it."],
  [/false consensus/i, "Nobody in Tessa's close circle enjoys voice messages, so she assumes most people dislike them. At her new job, voice messages turn out to be the team's favorite way to check in."],
  [/affective forecasting|impact bias/i, "Omar expects a missed promotion to ruin the whole month. A week later he is still disappointed, but dinner with a friend and a good day at work matter more than he predicted."],
  [/peak.end rule/i, "Two hikes are equally long. One ends with a steep, frustrating climb. The other finishes at a quiet viewpoint. The next day, the ending dominates how the hikers describe each trip."],
  [/hedonic adaptation|hedonic treadmill/i, "The first week in her new apartment, Sara notices how much sunlight it gets every morning. A few months later, the same bright room feels ordinary."],
  [/learned helplessness/i, "After several practice problems with no possible solution, Mina assumes the next one is impossible too. This time there is a solution, but she stops before trying it."],
  [/self.efficacy/i, "Raj finds presentations intimidating. After explaining one slide successfully in a practice session, he feels more confident about presenting the next one."],
  [/reactance/i, "Kai was already planning to tidy his desk. When someone orders him to do it immediately, he feels an urge to put it off, even though his original plan made sense."],
  [/developmental psychology|child development|object permanence/i, "A toddler watches their dad hide a toy under a cloth and lifts the cloth to find it. The small game gives Dad an easy way to observe what the toddler expects."],
  [/cognitive psychology|working memory|short.term memory/i, "Nina repeats a door code while walking up the stairs. A neighbor asks her a question, and by the time she reaches the door she has to look the code up again."],
  [/placebo/i, "Two runners try an identical flavored drink. One is told it is designed to improve stamina and expects the run to feel easier. Their impressions can differ even though the drinks are the same."],
  [/reinforcement|operant conditioning|behaviorism/i, "A child earns a sticker whenever they remember to put their shoes away. After a few days, they are more likely to put them away without being asked."],
  [/social psychology|conformity|peer influence/i, "In a group chat, Niko is leaning toward a different restaurant. After four friends vote for the same place, he goes along with their choice without sharing his first pick."],
  [/personality psychology|personality trait/i, "Two roommates join the same club. One introduces herself to everyone at the first meeting. The other prefers to get to know members one at a time."],
  [/introduction to psychology|^psychology$|human psychology/i, "Two students get the same grade. One sees it as evidence that their study plan worked. The other sees room to improve. Psychology asks what shapes those different interpretations."],
];

export function sectionExample(title: string) {
  const match = examples.find(([pattern]) => pattern.test(title));
  if (match) return { label: "Hypothetical example", text: match[1] };
  return {
    label: "Try an example",
    text: "Pick one detail from this section and picture a situation where you could observe it. What would you see, and what would help you tell it apart from a similar situation?",
  };
}
