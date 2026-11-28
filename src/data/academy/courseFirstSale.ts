import type { AcademyCourse } from "../../types/academy";

export const COURSE_FIRST_SALE: AcademyCourse = {
  id: "first-sale",
  slug: "first-sale",
  publicPath: "/academy/first-sale",
  title: "Advanced: How to Make Your First Sale",
  subtitle: "First Sale™ — Build A Repeatable System That Turns Content Into Customers",
  description:
    "An interactive five-phase business operating manual derived directly from First Sale™ by Doug Key (Human Intelligence Network). Covers Foundation, Build (Positioning, Customer Blueprint, Offer Builder, Pricing), Attract (Content Engine, Pillars, Hooks, Conversations, Weekly System), Convert (Discovery, Trust, Offer Presentation, Objections, Follow-Up, Customer Acquisition), and Operate (Daily OS, Weekly Review, 30-Day Growth System, Monthly Dashboard, Final Commitment) with all 19 Intelligence Accelerator prompts.",
  difficulty: "Advanced",
  courseVersion: "1.0.0",
  author: "Doug Key",
  publisher: "Human Intelligence Network",
  copyrightNotice: "Copyright © 2026 Doug Key · Presented by Human Intelligence Network",
  educationalDisclaimer:
    "This book is designed for educational purposes only. Results depend on consistent execution. No income or business results are guaranteed.",
  sourcePdfTitle: "First Sale™ — Get Your First Sale (Original 79-Page Operating Manual)",
  sourcePdfUrl: "/assets/aistudio/Get_Your_First_Sale_df3f37d5.pdf",
  totalSourcePages: 79,
  estimatedHours: "6 hours",
  learningObjectives: [
    "Install the First Sale Operating Model™ and define your personal revenue baseline and target date.",
    "Build four core business assets: Positioning Statement, Customer Blueprint, Sellable Offer, and Pricing Strategy.",
    "Run The Content Engine™ across four content categories, four pillars, five hook frameworks, and a 7-day publishing system.",
    "Master ethical conversion through discovery questions, trust builders, clear offer invitations, objection navigation, and professional follow-up.",
    "Operate your business on repeatable daily, weekly, and 30-day scorecards and dashboards rather than fluctuating motivation.",
    "Execute all 19 Human Intelligence Accelerator prompts using your real Creator Context and workbook data.",
  ],
  seoTitle: "Advanced: How to Make Your First Sale (First Sale™) | ContentPaysUs Academy",
  seoDescription:
    "Complete 5-phase interactive operating manual derived from First Sale™ by Doug Key. Build positioning, customer blueprints, offers, a content engine, ethical sales conversations, and daily operating systems.",
  modules: [
    // =========================================================================
    // PHASE 1: FOUNDATION (pp. 1-11)
    // =========================================================================
    {
      id: "fs-phase-1",
      number: 1,
      code: "Phase 1",
      phaseName: "Foundation",
      title: "Phase 1: Foundation",
      subtitle: "Establish your mission, Human Intelligence Philosophy, and First Sale Command Center",
      sourcePages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      lessons: [
        {
          id: "fs-p1-l1",
          code: "Phase 1 · Lesson 1",
          title: "Welcome, Operating Manual Cadence & Human Intelligence Philosophy",
          subtitle: "Why your first sale is proof of value and how humans lead while AI accelerates",
          sourcePages: [1, 2, 3, 4, 5, 6],
          estimatedMinutes: 15,
          introduction:
            "First Sale™ is not a motivational book to read once and forget—it is an operating manual designed to help you build a repeatable system that turns content into paying customers. Your first sale is more than money; it is concrete proof that your ideas solve real problems.",
          learningObjectives: [
            "Follow the seven-part operating structure used across every operation in this manual.",
            "Apply the Human Intelligence Philosophy so AI accelerates your clarity without replacing your judgment.",
            "Adopt the mission: one real paying customer outweighs a thousand passive followers.",
          ],
          coreSections: [
            {
              heading: "How To Use This Operating Manual",
              paragraphs: [
                "Each operation follows a disciplined seven-part sequence so you move cleanly from understanding into tangible business assets:",
              ],
              bullets: [
                "Objective — The exact business outcome this operation creates.",
                "Core Lesson — The mental model and practical principles behind the system.",
                "Operating Model — The step-by-step causal sequence that turns effort into results.",
                "Blueprint — Your interactive workbook asset built in your own words.",
                "Intelligence Accelerator — A structured AI prompt tailored to refine your asset.",
                "Action Plan — Concrete execution steps to complete immediately.",
                "Capability Unlocked — The durable business skill installed when the operation is complete.",
              ],
            },
            {
              heading: "The Human Intelligence Philosophy",
              paragraphs: [
                "Artificial intelligence can organize drafts, brainstorm angles, and accelerate execution—but it cannot replace human responsibility. You remain the leader of your business.",
                "Five uniquely human qualities drive trust and sales: Judgment, Experience, Creativity, Empathy, and Purpose. Use AI as an accelerator while keeping your human voice and standards in command.",
              ],
            },
            {
              heading: "Your Mission: One Customer Changes Everything",
              paragraphs: [
                "Most creators chase audience size while delaying monetization indefinitely. One paying customer who receives a real result transforms your confidence, proves market demand, and creates the foundation for every future sale.",
                "Educational Disclaimer (preserved from source): This book is designed for educational purposes only. Results depend on consistent execution. No income or business results are guaranteed.",
              ],
              callout: "1 real customer > 1,000 passive followers.",
            },
          ],
          keyPrinciples: [
            "Your first sale is proof that your expertise creates value people gladly pay for.",
            "AI assists, organizes, and accelerates; humans own Judgment, Experience, Creativity, Empathy, and Purpose.",
            "Treat every phase as an operation to execute, not passive reading.",
          ],
          operatingModels: [
            {
              id: "fs-model-manual-cadence",
              title: "The 7-Part Operation Cadence",
              subtitle: "Every operation moves from understanding to a real capability unlocked",
              layout: "flow",
              steps: [
                { label: "Objective" },
                { label: "Core Lesson" },
                { label: "Operating Model" },
                { label: "Blueprint" },
                { label: "Intelligence Accelerator" },
                { label: "Action Plan" },
                { label: "Capability Unlocked" },
              ],
            },
          ],
          actionSteps: [
            { id: "fs-p1l1-1", text: "Commit to completing every interactive Blueprint in sequence rather than skimming ahead." },
            { id: "fs-p1l1-2", text: "Keep your Creator Context updated so Intelligence Accelerators reflect your authentic voice." },
            { id: "fs-p1l1-3", text: "Bookmark or download the original 79-page First Sale™ PDF for offline study." },
          ],
          keyTakeaways: [
            "First Sale™ is a build-as-you-go business operating system.",
            "Human judgment, empathy, and lived experience remain the core competitive advantage.",
            "Your primary mission is earning and serving your first real paying customer.",
          ],
          appActions: [
            {
              label: "Review Creator Context",
              description: "Verify your voice, background, and mission in Creator Context & Intelligence Hub.",
              targetType: "workspace-tab",
              target: "profile",
            },
          ],
        },
        {
          id: "fs-p1-l2",
          code: "Phase 1 · Lesson 2",
          title: "First Sale Command Center, Operating Model™ & Foundation Blueprint",
          subtitle: "Diagnose the real bottleneck, baseline your metrics, and lock in your first sale target",
          sourcePages: [6, 7, 8, 9, 10, 11],
          estimatedMinutes: 25,
          introduction:
            "The biggest mistake most creators make is assuming they have a content problem when they actually have a conversion and business structure problem. Installing the First Sale Operating Model™ connects attention directly to trust, offers, customers, and compounding growth.",
          learningObjectives: [
            "Internalize the 9-stage First Sale Operating Model™.",
            "Establish an honest numeric baseline inside your First Sale Command Center.",
            "Complete your Foundation Blueprint and generate your personalized 30-day action plan.",
          ],
          coreSections: [
            {
              heading: "The Biggest Mistake Most Creators Make",
              paragraphs: [
                "Posting more content without positioning, a clear offer, or a conversation pathway simply creates busy work. Content alone does not pay bills—a clear business system powered by content does.",
                "When you install the full sequence—Attention → Conversation → Trust → Offer → Customer → Proof → Confidence → Consistency → Growth—every post has a purpose.",
              ],
            },
            {
              heading: "Establishing Your Baseline & Target Date",
              paragraphs: [
                "Clarity starts with truth. Record your current monthly revenue, audience size, offer status, email list, weekly conversations, customer count, and single biggest bottleneck inside the First Sale Command Center below, then set a concrete target date for your first sale.",
              ],
            },
          ],
          keyPrinciples: [
            "Most creators face a business-system and conversion gap, not just a content-volume gap.",
            "Honest baseline numbers replace vague anxiety with actionable focus.",
            "Proof from your first customer fuels confidence, consistency, and durable growth.",
          ],
          operatingModels: [
            {
              id: "fs-model-operating-model",
              title: "The First Sale Operating Model™",
              subtitle: "The complete causal chain from attention to sustainable creator growth",
              layout: "flow",
              steps: [
                { label: "Attention" },
                { label: "Conversation" },
                { label: "Trust" },
                { label: "Offer" },
                { label: "Customer" },
                { label: "Proof" },
                { label: "Confidence" },
                { label: "Consistency" },
                { label: "Growth" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-command-center",
              title: "First Sale Command Center",
              subtitle: "Record your honest baseline metrics and your first sale target goal",
              fields: [
                { id: "cc_monthly_revenue", label: "Current Monthly Revenue ($)", type: "text", placeholder: "$0" },
                { id: "cc_current_audience", label: "Current Audience (Main platforms & focus)", type: "text", placeholder: "e.g., Threads, email, LinkedIn" },
                { id: "cc_current_offer", label: "Current Offer (if any)", type: "text", placeholder: "e.g., None yet / 1:1 coaching / starter guide" },
                { id: "cc_followers", label: "Current Followers", type: "number", placeholder: "0" },
                { id: "cc_email_subscribers", label: "Current Email Subscribers", type: "number", placeholder: "0" },
                { id: "cc_weekly_conversations", label: "Weekly Real Conversations", type: "number", placeholder: "0" },
                { id: "cc_current_customers", label: "Current Paying Customers", type: "number", placeholder: "0" },
                { id: "cc_biggest_challenge", label: "Biggest Challenge Right Now", type: "textarea", placeholder: "What is currently stopping you from earning your first sale?" },
                { id: "cc_goal_statement", label: "My Goal: I will earn my first sale by", type: "text", placeholder: "State what you will sell and how" },
                { id: "cc_target_date", label: "Target Date", type: "date" },
                { id: "cc_why_matters", label: "Why This Goal Matters", type: "textarea", placeholder: "What does earning your first verified sale unlock for your life and business?" },
              ],
            },
            {
              id: "fs-wb-foundation-blueprint",
              title: "Foundation Blueprint",
              subtitle: "Clarify your starting expertise, target buyer, and commitment",
              fields: [
                { id: "fb_skills", label: "1. What skills, knowledge, or experience do I already have?", type: "textarea" },
                { id: "fb_who_help", label: "2. Who do I feel most qualified and motivated to help?", type: "textarea" },
                { id: "fb_problem", label: "3. What urgent, practical problem can I help them solve?", type: "textarea" },
                { id: "fb_hours_week", label: "4. How many focused hours per week will I dedicate to building this system?", type: "text", placeholder: "e.g., 7 hours/week (1 hour/day)" },
                { id: "fb_obstacle_plan", label: "5. What distraction or fear must I overcome to stay consistent?", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-01",
              number: 1,
              title: "Intelligence Accelerator #1 — 30-Day First Sale Business Coach",
              roleTitle: "Business Coach",
              promptText:
                "Act as a practical business coach helping a creator make their first sale online. Based on my current baseline, skills, audience, biggest challenge, and target date, identify my single highest-leverage bottleneck and create a clear, realistic 30-day action plan broken down week by week so I can move from Attention to Conversation, Trust, Offer, and my First Customer.",
              expectedOutputSummary: "A week-by-week 30-day action plan diagnosing your top bottleneck and clear execution milestones.",
              sourcePages: [10, 11],
            },
          ],
          actionSteps: [
            { id: "fs-p1l2-1", text: "Fill out every baseline metric in your First Sale Command Center honestly." },
            { id: "fs-p1l2-2", text: "Set a concrete Target Date and write why earning your first sale matters." },
            { id: "fs-p1l2-3", text: "Complete all 5 Foundation Blueprint fields." },
            { id: "fs-p1l2-4", text: "Run Intelligence Accelerator #1 and save your personalized 30-day plan." },
            { id: "fs-p1l2-5", text: "Proceed immediately to Phase 2: Build to craft your four core business assets." },
          ],
          keyTakeaways: [
            "Every stage of the First Sale Operating Model™ builds on the previous stage.",
            "Measuring your starting baseline eliminates guesswork and reveals your true bottleneck.",
            "Capability Unlocked: Business Foundation.",
          ],
          capabilityUnlocked: "Business Foundation",
          appActions: [
            {
              label: "Save Foundation to Creator Context",
              description: "Review and align your Business Profile in Creator Context & Intelligence Hub.",
              targetType: "workspace-tab",
              target: "profile",
            },
            {
              label: "Open Shared Projects",
              description: "Track your 30-day First Sale milestone inside Shared Creator Projects.",
              targetType: "workspace-tab",
              target: "projects",
            },
          ],
        },
      ],
    },

    // =========================================================================
    // PHASE 2: BUILD (pp. 11-26)
    // =========================================================================
    {
      id: "fs-phase-2",
      number: 2,
      code: "Phase 2",
      phaseName: "Build",
      title: "Phase 2: Build",
      subtitle: "Build a business people understand, trust, and buy from",
      sourcePages: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26],
      lessons: [
        {
          id: "fs-p2-op1",
          code: "Phase 2 · Operation 1",
          title: "Positioning — Clarity Creates Customers",
          subtitle: "Define who you help, what you solve, and why your approach stands apart in under 10 seconds",
          sourcePages: [11, 12, 13, 14, 15, 16],
          estimatedMinutes: 20,
          introduction:
            "Phase 2 installs the four essential assets every paying business requires: Positioning, a Customer Blueprint, a Sellable Offer, and a Pricing Strategy. It begins with Positioning—because confused prospects never buy.",
          learningObjectives: [
            "Structure your positioning using the WHO → PROBLEM → OUTCOME → DIFFERENCE model.",
            "Distinguish weak generic claims from clear, customer-focused positioning statements.",
            "Build and refine a crisp positioning statement anyone grasps in under 10 seconds.",
          ],
          coreSections: [
            {
              heading: "Why Clarity Creates Customers",
              paragraphs: [
                "People do not buy because you sound clever—they buy because they immediately recognize themselves in the problem you solve and trust the outcome you guide them toward.",
                "Use four clear building blocks: WHO you serve, the specific PROBLEM they face, the concrete OUTCOME they want, and the DIFFERENCE (without the usual friction or downside).",
              ],
            },
          ],
          keyPrinciples: [
            "Four Phase 2 assets power every sale: Positioning, Customer Blueprint, Offer, and Pricing.",
            "Clarity beats cleverness—if a visitor cannot grasp what you do in 10 seconds, they scroll away.",
            "Strong positioning names the specific person, problem, result, and unwanted friction removed.",
          ],
          practicalExamples: [
            {
              title: "Weak vs. Better vs. Strong Positioning (From First Sale™)",
              content: "Notice how specificity immediately turns vague descriptions into compelling positioning:",
              comparison: {
                weak: '"I help people succeed online and grow their brand."',
                better: '"I help creators grow their social media audience and make sales."',
                strong:
                  '"I help new creators turn their content into their first paying customers using a simple daily system—without needing a massive audience or complex funnels."',
              },
            },
          ],
          operatingModels: [
            {
              id: "fs-model-positioning",
              title: "Positioning Operating Model",
              layout: "flow",
              steps: [
                { label: "WHO", detail: "Specific person you serve" },
                { label: "PROBLEM", detail: "Painful bottleneck solved" },
                { label: "OUTCOME", detail: "Clear result achieved" },
                { label: "DIFFERENCE", detail: "Without unwanted friction" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-positioning",
              title: "Positioning Blueprint",
              subtitle: "Construct your exact four-part positioning statement",
              fields: [
                { id: "pos_i_help", label: "I Help (WHO)", type: "text", placeholder: "e.g., Solo coaches and digital creators..." },
                { id: "pos_solve", label: "Solve (PROBLEM)", type: "text", placeholder: "e.g., inconsistent leads and stalled audience monetization..." },
                { id: "pos_so_they_can", label: "So They Can (OUTCOME)", type: "text", placeholder: "e.g., earn their first consistent paying customers..." },
                { id: "pos_without", label: "Without (DIFFERENCE)", type: "text", placeholder: "e.g., sleazy sales tactics or complicated ad funnels..." },
                {
                  id: "pos_statement",
                  label: "My Positioning Statement (Combine into one crisp sentence under 10 seconds to read)",
                  type: "textarea",
                  placeholder: "I help [WHO] solve [PROBLEM] so they can [OUTCOME] without [DIFFERENCE].",
                },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-02",
              number: 2,
              title: "Intelligence Accelerator #2 — Positioning Strategist",
              roleTitle: "Positioning Strategist",
              promptText:
                "Act as a sharp positioning strategist. Using my Creator Context and Positioning Blueprint answers (WHO, PROBLEM, OUTCOME, DIFFERENCE), write 5 clear, persuasive positioning statements that anyone can read and understand in under 10 seconds. Avoid buzzwords and vague hype—make each statement direct, human, and outcome-focused.",
              expectedOutputSummary: "5 crisp, jargon-free positioning statements readable in under 10 seconds.",
              sourcePages: [15],
            },
          ],
          actionSteps: [
            { id: "fs-p2o1-1", text: "Complete all 5 fields in your Positioning Blueprint." },
            { id: "fs-p2o1-2", text: "Run Intelligence Accelerator #2 to compare 5 sharp variations." },
            { id: "fs-p2o1-3", text: "Read your chosen positioning statement aloud—confirm it takes under 10 seconds." },
            { id: "fs-p2o1-4", text: "Test it with one real person and ask them to repeat back what you do." },
            { id: "fs-p2o1-5", text: "Update your social bio and Creator Context once you approve your final wording." },
          ],
          keyTakeaways: [
            "Clarity creates customers; vague positioning loses attention immediately.",
            "WHO → PROBLEM → OUTCOME → DIFFERENCE produces unmistakable authority.",
            "Capability Unlocked: Professional Positioning Statement.",
          ],
          capabilityUnlocked: "Professional Positioning Statement",
          appActions: [
            {
              label: "Update Positioning in Creator Context",
              description: "Review and save your approved positioning inside Creator Context & Intelligence Hub.",
              targetType: "workspace-tab",
              target: "profile",
            },
          ],
        },
        {
          id: "fs-p2-op2",
          code: "Phase 2 · Operation 2",
          title: "Customer Blueprint — Stop Selling To Everyone",
          subtitle: "Map the exact transformation your buyer wants so your content and offer speak directly to them",
          sourcePages: [16, 17, 18],
          estimatedMinutes: 20,
          introduction:
            "People do not buy PDFs, videos, or coaching calls—people buy progress. When you understand your customer's current reality, daily frustration, and desired future better than they can articulate it themselves, trust forms automatically.",
          learningObjectives: [
            "Map your buyer's journey across Current Situation, Problem, Frustration, Desired Future, and Transformation.",
            "Complete the 7-question Customer Blueprint in clear, grounded language.",
            "Use Intelligence Accelerator #3 to synthesize a detailed 7-part customer profile.",
          ],
          coreSections: [
            {
              heading: "People Buy Progress, Not Formats",
              paragraphs: [
                "Trying to speak to everyone dilutes your message until nobody feels understood. Focus deeply on one real buyer persona: where they stand today, what keeps stalling them, what frustrates them most, and what concrete transformation makes their life noticeably better.",
              ],
            },
          ],
          keyPrinciples: [
            "Customers buy progress from their Current Situation to their Desired Future.",
            "Specificity signals deep empathy and competence.",
            "Ground your Customer Blueprint in real language and real conversations—not guesswork.",
          ],
          operatingModels: [
            {
              id: "fs-model-customer",
              title: "Customer Transformation Model",
              layout: "flow",
              steps: [
                { label: "Current Situation", detail: "Where they are today" },
                { label: "Problem", detail: "The core obstacle" },
                { label: "Frustration", detail: "Why staying stuck hurts" },
                { label: "Desired Future", detail: "Where they want to arrive" },
                { label: "Transformation", detail: "The bridge your offer builds" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-customer",
              title: "Customer Blueprint (7 Questions)",
              subtitle: "Define your exact customer clearly so every post and offer resonates",
              fields: [
                { id: "cb_who", label: "1. Who is your ideal customer? (Role, stage, life/business context)", type: "textarea" },
                { id: "cb_current", label: "2. What is their current situation right now?", type: "textarea" },
                { id: "cb_problem", label: "3. What is the main problem slowing them down?", type: "textarea" },
                { id: "cb_frustration", label: "4. What frustrates them most about what they have tried so far?", type: "textarea" },
                { id: "cb_desired_future", label: "5. What does their desired future look like 90 days from now?", type: "textarea" },
                { id: "cb_objections", label: "6. What doubts or fears make them hesitate to buy a solution?", type: "textarea" },
                { id: "cb_where_hangout", label: "7. Where do they spend time online and what questions do they ask?", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-03",
              number: 3,
              title: "Intelligence Accelerator #3 — Customer Research Expert",
              roleTitle: "Customer Research Expert",
              promptText:
                "Act as a customer research expert. Using my Customer Blueprint responses and Creator Context, build a clear 7-part ideal customer profile covering: (1) Current Situation, (2) Core Problem, (3) Emotional & Practical Frustrations, (4) Desired Future Outcome, (5) Exact Words & Questions They Use, (6) Buying Objections, and (7) Fastest Quick-Win Value I Can Deliver.",
              expectedOutputSummary: "A structured 7-part ideal customer profile grounded in your workbook inputs.",
              sourcePages: [18],
            },
          ],
          actionSteps: [
            { id: "fs-p2o2-1", text: "Answer all 7 Customer Blueprint questions honestly using real buyer language." },
            { id: "fs-p2o2-2", text: "Run Intelligence Accelerator #3 to sharpen your 7-part customer profile." },
            { id: "fs-p2o2-3", text: "Highlight 3 exact phrases your customer uses to describe their problem." },
            { id: "fs-p2o2-4", text: "Keep this profile open while building your Offer in Operation 3." },
          ],
          keyTakeaways: [
            "People buy meaningful progress, never raw information formats.",
            "Deep customer clarity makes content, hooks, and sales conversations effortless.",
            "Capability Unlocked: Customer Blueprint.",
          ],
          capabilityUnlocked: "Customer Blueprint",
          appActions: [
            {
              label: "Validate Demand in DemandWorks",
              description: "Explore buyer demand angles and real audience questions in DemandWorks.",
              targetType: "app",
              target: "demandworks",
            },
          ],
        },
        {
          id: "fs-p2-op3",
          code: "Phase 2 · Operation 3",
          title: "Offer Builder — People Buy Outcomes",
          subtitle: "Package your expertise into a clear, sellable offer focused on transformation",
          sourcePages: [19, 20, 21],
          estimatedMinutes: 20,
          introduction:
            "Features explain what is inside, benefits persuade why it helps, and transformation sells. An irresistible first offer does not need to be bloated—it needs to solve one real problem cleanly and deliver a recognizable outcome.",
          learningObjectives: [
            "Structure your offer through Problem → Solution → Transformation → Offer.",
            "Translate features into concrete outcomes and clear deliverables.",
            "Complete your Offer Blueprint and refine it with Intelligence Accelerator #4.",
          ],
          coreSections: [
            {
              heading: "Features Explain, Benefits Persuade, Transformation Sells",
              paragraphs: [
                "Do not overwhelm your first buyers with a 40-hour encyclopedia. Package a practical solution—a focused guide, system, toolkit, workshop, or sprint—that takes them cleanly from Problem to Transformation.",
              ],
            },
          ],
          keyPrinciples: [
            "Features explain; benefits persuade; transformation sells.",
            "A clear, focused starter offer sells faster and delivers better results than an oversized bundle.",
            "State clearly who the offer is for, what problem it solves, and what concrete outcome buyers gain.",
          ],
          practicalExamples: [
            {
              title: "First Sale™ Worked Offer Example",
              content:
                "• Problem: Creators post consistently but have zero system to turn attention into customers.\n• Solution: A step-by-step five-phase operating manual with blueprints and daily scorecards.\n• Transformation: Move from posting without sales to running a repeatable customer acquisition system.\n• Offer: First Sale™ Complete Operating System & Workbook.",
            },
          ],
          operatingModels: [
            {
              id: "fs-model-offer",
              title: "Offer Builder Operating Model",
              layout: "flow",
              steps: [
                { label: "Problem", detail: "Urgent bottleneck" },
                { label: "Solution", detail: "Practical mechanism" },
                { label: "Transformation", detail: "Tangible before → after" },
                { label: "Offer", detail: "Clear, deliverable package" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-offer",
              title: "Offer Blueprint",
              subtitle: "Define your sellable first offer across five clear elements",
              fields: [
                { id: "ob_name", label: "1. Offer Name", type: "text", placeholder: "Clear, outcome-focused title" },
                { id: "ob_problem", label: "2. Exact Problem It Solves", type: "textarea" },
                { id: "ob_solution", label: "3. What Is Included (Deliverables & Format)", type: "textarea", placeholder: "e.g., Operating guide, templates, checklist, walkthrough..." },
                { id: "ob_transformation", label: "4. Clear Transformation / Outcome for the Buyer", type: "textarea" },
                { id: "ob_timeline", label: "5. How Quickly Can a Committed Buyer Experience Value?", type: "text", placeholder: "e.g., Within their first weekend / 7 days" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-04",
              number: 4,
              title: "Intelligence Accelerator #4 — Offer Review & Rewrite",
              roleTitle: "Offer Strategist",
              promptText:
                "Review my Offer Blueprint and rewrite my offer positioning so it focuses clearly on outcomes and transformation rather than just listing features. Provide: (1) an honest critique of any vague spots, (2) a sharper rewritten offer description, (3) 3 clear deliverable bullets framed around buyer outcomes, and (4) a transparent 'Who this is for / Who should skip it' note.",
              expectedOutputSummary: "Offer critique, sharper transformation-focused rewrite, outcome bullets, and honest fit criteria.",
              sourcePages: [21],
            },
          ],
          actionSteps: [
            { id: "fs-p2o3-1", text: "Complete all 5 Offer Blueprint fields cleanly." },
            { id: "fs-p2o3-2", text: "Run Intelligence Accelerator #4 to review and strengthen your offer language." },
            { id: "fs-p2o3-3", text: "Trim unnecessary fluff so your first buyer reaches a quick, clear win." },
            { id: "fs-p2o3-4", text: "Draft or package your offer inside OfferWorks or ProductWorks." },
          ],
          keyTakeaways: [
            "Buyers pay for clear transformation, not bloated feature lists.",
            "Problem → Solution → Transformation → Offer keeps your package sharp.",
            "Capability Unlocked: Sellable Offer.",
          ],
          capabilityUnlocked: "Sellable Offer",
          appActions: [
            {
              label: "Design Offer in OfferWorks",
              description: "Build and store your structured offer inside OfferWorks.",
              targetType: "app",
              target: "offerworks",
            },
            {
              label: "Build Asset in ProductWorks",
              description: "Generate your downloadable guide, checklist, or workbook in ProductWorks.",
              targetType: "app",
              target: "productworks",
            },
          ],
        },
        {
          id: "fs-p2-op4",
          code: "Phase 2 · Operation 4",
          title: "Pricing & Business Command Center",
          subtitle: "Choose a confident validation price using The Pricing Ladder™ and complete Phase 2",
          sourcePages: [22, 23, 24, 25, 26],
          estimatedMinutes: 25,
          introduction:
            "When earning your first sale, your goal is validation, not perfection. Pricing should be simple, fair, and easy for both you and your buyer to say yes to with confidence.",
          learningObjectives: [
            "Position your first offer clearly on The Pricing Ladder™.",
            "Pass the 3-question Pricing Confidence Test before launching.",
            "Consolidate all four Phase 2 assets into your Business Command Center.",
          ],
          coreSections: [
            {
              heading: "Validation Over Optimization & The Pricing Ladder™",
              paragraphs: [
                "Do not stall for months agonizing over complex pricing tiers. Pick a clear starting price that validates demand quickly, delivers far more value than it costs, and builds real customer proof.",
                "The Pricing Ladder™ maps three clean tiers: Starter Offer ($19–$49 for a Quick Win), Core Offer ($49–$149 for a Complete System), and Premium Offer ($150+ for hands-on Implementation).",
              ],
            },
            {
              heading: "The Pricing Confidence Test",
              paragraphs: [
                "Ask yourself three Yes/No questions: Can I state this price calmly without apologizing? Does the value clearly exceed the price? Would I gladly pay this price myself if I had this exact problem? If any answer is No, either strengthen the offer's clarity/value or adjust the price until all three answers are Yes.",
              ],
            },
          ],
          keyPrinciples: [
            "Prioritize real market validation over theoretical pricing optimization.",
            "Match your offer depth cleanly to Starter ($19–49), Core ($49–149), or Premium ($150+).",
            "You must feel calm, honest confidence when stating your price.",
          ],
          operatingModels: [
            {
              id: "fs-model-pricing-ladder",
              title: "The Pricing Ladder™",
              subtitle: "Match offer depth cleanly to buyer commitment and outcome",
              layout: "ladder",
              steps: [
                { label: "Starter Offer", meta: "$19 – $49", detail: "Quick Win — checklist, focused guide, or template" },
                { label: "Core Offer", meta: "$49 – $149", detail: "Complete System — playbook, workbook, or structured course" },
                { label: "Premium Offer", meta: "$150+", detail: "Implementation — 1:1 guidance, audit, or done-with-you sprint" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-pricing",
              title: "Pricing Blueprint & Confidence Test",
              subtitle: "Select your validation price and verify all three confidence checks",
              ruleNote: "Rule: If any answer below is 'No', strengthen the offer value or adjust the price until all three are 'Yes'.",
              fields: [
                { id: "pr_offer", label: "Offer", type: "text", placeholder: "Your sellable offer title" },
                { id: "pr_price", label: "Price ($)", type: "text", placeholder: "e.g., $29 or $79" },
                { id: "pr_why", label: "Why this price makes sense for my first buyers", type: "textarea" },
                { id: "pr_value", label: "How this offer creates far more value than its price", type: "textarea" },
                { id: "pr_test_1", label: "Confidence Test 1: Can I state this price clearly without hesitation or apology?", type: "yesno" },
                { id: "pr_test_2", label: "Confidence Test 2: Does the buyer receive clear value well beyond the price?", type: "yesno" },
                { id: "pr_test_3", label: "Confidence Test 3: Would I gladly buy this myself if I faced this exact problem?", type: "yesno" },
              ],
            },
            {
              id: "fs-wb-business-cc",
              title: "Business Command Center (Phase 2 Master Summary)",
              subtitle: "Unify all seven foundational decisions of your creator business on one screen",
              fields: [
                { id: "bcc_positioning", label: "1. Positioning", type: "textarea" },
                { id: "bcc_customer", label: "2. Customer", type: "text" },
                { id: "bcc_problem", label: "3. Problem", type: "textarea" },
                { id: "bcc_offer", label: "4. Offer", type: "text" },
                { id: "bcc_transformation", label: "5. Transformation", type: "textarea" },
                { id: "bcc_price", label: "6. Price", type: "text" },
                { id: "bcc_primary_cta", label: "7. Primary CTA (How interested people take the next step)", type: "text", placeholder: "e.g., Reply 'SYSTEM' or visit my offer link" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-05",
              number: 5,
              title: "Intelligence Accelerator #5 — Pricing Strategist",
              roleTitle: "Pricing Strategist",
              promptText:
                "Act as a pragmatic pricing strategist for an independent creator launching their first offer. Based on my Offer Blueprint, Customer Blueprint, and The Pricing Ladder™ (Starter $19–49, Core $49–149, Premium $150+), recommend 3 concrete pricing options with pros, cons, value framing, and which single option is best for validating my very first sale quickly.",
              expectedOutputSummary: "3 tailored pricing options mapped to The Pricing Ladder™ with a clear recommendation for fast validation.",
              sourcePages: [24],
            },
          ],
          actionSteps: [
            { id: "fs-p2o4-1", text: "Complete your Pricing Blueprint and pick a clean launch price." },
            { id: "fs-p2o4-2", text: "Verify all 3 Pricing Confidence Test questions answer 'Yes'." },
            { id: "fs-p2o4-3", text: "Run Intelligence Accelerator #5 to pressure-test your 3 pricing options." },
            { id: "fs-p2o4-4", text: "Fill out all 7 fields of your Business Command Center." },
            { id: "fs-p2o4-5", text: "Review your Phase 2 assets together to ensure total alignment before Phase 3." },
          ],
          keyTakeaways: [
            "Your first price is a validation tool, not a permanent tattoo.",
            "The Business Command Center aligns Positioning, Customer, Problem, Offer, Transformation, Price, and CTA.",
            "Capability Unlocked: Business Foundation Complete.",
          ],
          capabilityUnlocked: "Business Foundation Complete",
          appActions: [
            {
              label: "Update Offer & Pricing in OfferWorks",
              description: "Save your validated price and CTA inside OfferWorks.",
              targetType: "app",
              target: "offerworks",
            },
            {
              label: "Review Business Profile",
              description: "Ensure your Creator Context & Business Profile match your Business Command Center.",
              targetType: "workspace-tab",
              target: "profile",
            },
          ],
        },
      ],
    },

    // =========================================================================
    // PHASE 3: ATTRACT (pp. 26-42)
    // =========================================================================
    {
      id: "fs-phase-3",
      number: 3,
      code: "Phase 3",
      phaseName: "Attract",
      title: "Phase 3: Attract",
      subtitle: "Build a content engine that creates conversations, trust, and customers",
      sourcePages: [26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42],
      lessons: [
        {
          id: "fs-p3-op1",
          code: "Phase 3 · Operation 1",
          title: "The Content Engine™ — Content Is A Business Asset",
          subtitle: "Turn daily ideas into trust and buying opportunities using four strategic content categories",
          sourcePages: [26, 27, 28, 29, 30],
          estimatedMinutes: 20,
          introduction:
            "Now that your business foundation is built, Phase 3 installs a content system designed specifically to generate conversations, authority, and buyer opportunities—not random vanity views.",
          learningObjectives: [
            "Apply The Content Engine™ sequence from Idea to Opportunity.",
            "Balance all four business-building content categories: Teach, Challenge, Connect, and Convert.",
            "Build your Content Blueprint and generate 20 targeted post ideas.",
          ],
          coreSections: [
            {
              heading: "Four Content Categories That Build Customers",
              paragraphs: [
                "Random posting creates unpredictable engagement. Structure your output deliberately across four complementary categories:",
              ],
              bullets: [
                "Teach — Share practical lessons, frameworks, and step-by-step clarity that prove competence.",
                "Challenge — Reframe common myths, unhelpful habits, or industry assumptions respectfully.",
                "Connect — Share personal stories, lessons learned, behind-the-scenes reality, and human perspective.",
                "Convert — Invite readers clearly to take the next step, explore your offer, or start a conversation.",
              ],
            },
          ],
          keyPrinciples: [
            "Content is a compounding business asset when tied directly to your positioning and offer.",
            "Every post moves a reader along IDEA → HOOK → VALUE → CONVERSATION → RELATIONSHIP → OPPORTUNITY.",
            "Rotate Teach, Challenge, Connect, and Convert so you build both trust and revenue.",
          ],
          operatingModels: [
            {
              id: "fs-model-content-engine",
              title: "The Content Engine™ Operating Model",
              layout: "flow",
              steps: [
                { label: "IDEA" },
                { label: "HOOK" },
                { label: "VALUE" },
                { label: "CONVERSATION" },
                { label: "RELATIONSHIP" },
                { label: "OPPORTUNITY" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-content-blueprint",
              title: "Content Blueprint",
              subtitle: "Align your content engine with your ideal buyer and offer",
              fields: [
                { id: "cnt_teach", label: "1. What practical topics will you TEACH to demonstrate expertise?", type: "textarea" },
                { id: "cnt_challenge", label: "2. What common myths or mistakes will you CHALLENGE?", type: "textarea" },
                { id: "cnt_connect", label: "3. What personal stories or real lessons will help readers CONNECT with you?", type: "textarea" },
                { id: "cnt_convert", label: "4. How will your CONVERT posts naturally invite readers toward your offer?", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-06",
              number: 6,
              title: "Intelligence Accelerator #6 — 20-Idea Content Strategist",
              roleTitle: "Content Strategist",
              promptText:
                "Act as a senior content strategist. Using my Creator Context, Business Command Center, and Content Blueprint, generate 20 specific, high-authority post ideas evenly organized across the Four Content Categories: 5 Teach, 5 Challenge, 5 Connect, and 5 Convert. Every idea must tie directly to my ideal customer's real problems and lead naturally toward my offer.",
              expectedOutputSummary: "20 strategic post ideas split cleanly across Teach, Challenge, Connect, and Convert.",
              sourcePages: [30],
            },
          ],
          actionSteps: [
            { id: "fs-p3o1-1", text: "Complete all 4 sections of your Content Blueprint." },
            { id: "fs-p3o1-2", text: "Run Intelligence Accelerator #6 to generate 20 category-balanced post ideas." },
            { id: "fs-p3o1-3", text: "Save your strongest 5 ideas directly into your ThreadsWorks Content Engine." },
          ],
          keyTakeaways: [
            "Content becomes a real business asset when it reliably produces conversations and trust.",
            "Teach, Challenge, Connect, and Convert keep your feed balanced and effective.",
            "Capability Unlocked: Content Strategy.",
          ],
          capabilityUnlocked: "Content Strategy",
          appActions: [
            {
              label: "Create Content in ThreadsWorks",
              description: "Draft posts from your four content categories inside Content Engine.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
        {
          id: "fs-p3-op2",
          code: "Phase 3 · Operation 2",
          title: "Build Your Content Pillars",
          subtitle: "Eliminate blank-page syndrome forever by anchoring your authority to four repeatable pillars",
          sourcePages: [30, 31, 32, 33],
          estimatedMinutes: 18,
          introduction:
            "Experts are known for something unmistakable. Four well-chosen content pillars give your audience instant clarity about what you stand for—and give you an endless supply of relevant post ideas.",
          learningObjectives: [
            "Select four strategic content pillars aligned with your offer and buyer journey.",
            "Build an initial 20-topic Idea Library (5 concrete topics per pillar).",
            "Expand your pillar library with Intelligence Accelerator #7.",
          ],
          coreSections: [
            {
              heading: "Experts Are Known for Something",
              paragraphs: [
                "In First Sale™, the example four pillars are Positioning, Content, Sales, and Business Building. Every post reinforces one of those four lanes so readers immediately associate your name with real expertise.",
              ],
            },
          ],
          keyPrinciples: [
            "Four focused pillars prevent random posting and build recognizable authority.",
            "Each pillar should connect directly to a problem your offer solves.",
            "Four pillars × five angles immediately unlock 20+ structured topics.",
          ],
          operatingModels: [
            {
              id: "fs-model-pillars",
              title: "Content Pillars Operating Model",
              layout: "flow",
              steps: [
                { label: "Pillar One", detail: "e.g., Positioning" },
                { label: "Pillar Two", detail: "e.g., Content" },
                { label: "Pillar Three", detail: "e.g., Sales" },
                { label: "Pillar Four", detail: "e.g., Business Building" },
                { label: "Unlimited Ideas", detail: "Repeatable authority engine" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-pillars",
              title: "Content Pillar Blueprint & Idea Library",
              subtitle: "Define your 4 pillars and list up to 5 concrete topics for each pillar",
              fields: [
                { id: "pil_1_name", label: "Pillar 1 Name", type: "text", placeholder: "e.g., Positioning" },
                { id: "pil_1_topics", label: "Pillar 1 — 5 Topic Ideas", type: "textarea", placeholder: "1.\n2.\n3.\n4.\n5." },
                { id: "pil_2_name", label: "Pillar 2 Name", type: "text", placeholder: "e.g., Content" },
                { id: "pil_2_topics", label: "Pillar 2 — 5 Topic Ideas", type: "textarea", placeholder: "1.\n2.\n3.\n4.\n5." },
                { id: "pil_3_name", label: "Pillar 3 Name", type: "text", placeholder: "e.g., Sales" },
                { id: "pil_3_topics", label: "Pillar 3 — 5 Topic Ideas", type: "textarea", placeholder: "1.\n2.\n3.\n4.\n5." },
                { id: "pil_4_name", label: "Pillar 4 Name", type: "text", placeholder: "e.g., Business Building" },
                { id: "pil_4_topics", label: "Pillar 4 — 5 Topic Ideas", type: "textarea", placeholder: "1.\n2.\n3.\n4.\n5." },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-07",
              number: 7,
              title: "Intelligence Accelerator #7 — Pillar Idea Library Generator",
              roleTitle: "Editorial Strategist",
              promptText:
                "Using my 4 Content Pillars and Creator Context, generate 20 specific, practical content ideas—5 clearly organized under each pillar. For each idea, include the target buyer pain point or goal and a 1-sentence core takeaway.",
              expectedOutputSummary: "20 structured topics grouped cleanly into 5 ideas per content pillar.",
              sourcePages: [33],
            },
          ],
          actionSteps: [
            { id: "fs-p3o2-1", text: "Name your 4 Core Content Pillars." },
            { id: "fs-p3o2-2", text: "Seed your Idea Library with topics across all 4 pillars." },
            { id: "fs-p3o2-3", text: "Run Intelligence Accelerator #7 and store your favorites in Content Library." },
          ],
          keyTakeaways: [
            "Four clear pillars build unmistakable topic authority.",
            "A populated Idea Library removes daily writer's block.",
            "Capability Unlocked: Content Pillars.",
          ],
          capabilityUnlocked: "Content Pillars",
          appActions: [
            {
              label: "Open Content Library",
              description: "Organize drafts and saved pillar topics in ThreadsWorks Library.",
              targetType: "workspace-tab",
              target: "library",
            },
          ],
        },
        {
          id: "fs-p3-op3",
          code: "Phase 3 · Operation 3",
          title: "Write Hooks That Earn Attention",
          subtitle: "Use five repeatable hook frameworks so your first sentence earns the next second",
          sourcePages: [33, 34, 35],
          estimatedMinutes: 18,
          introduction:
            "Your first sentence has one job: earn another second of attention. Mastering five straightforward hook frameworks makes your ideas stop the scroll cleanly without clickbait.",
          learningObjectives: [
            "Write clear opening hooks across all five First Sale™ Hook Frameworks.",
            "Keep hooks crisp, specific, and under 20 words.",
            "Build a reusable 50-hook library using Intelligence Accelerator #8.",
          ],
          coreSections: [
            {
              heading: "The Five Hook Frameworks",
              paragraphs: [
                "Use these five reliable opening structures across your four content pillars:",
              ],
              bullets: [
                "Problem Hook — Name an exact frustration your audience feels right now.",
                "Contrarian Hook — Challenge a popular but ineffective assumption calmly.",
                "Story Hook — Open inside a real turning point or specific moment.",
                "Curiosity Hook — Preview a concrete lesson or insight without manipulative clickbait.",
                "Observation Hook — Point out an unmistakable pattern you noticed in your work or industry.",
              ],
            },
          ],
          keyPrinciples: [
            "The first sentence earns the next second; clarity beats gimmickry.",
            "Great hooks stay concise—aim for under 20 words.",
            "Rotate Problem, Contrarian, Story, Curiosity, and Observation hooks to keep readers engaged.",
          ],
          practicalExamples: [
            {
              title: "Five Hook Framework Examples",
              content:
                "• Problem: Most creators post every day and still wonder why nobody buys.\n• Contrarian: You do not need 10,000 followers to earn your first sale.\n• Story: One honest reply in my comments led to my very first paying customer.\n• Curiosity: Four simple questions decide whether a visitor trusts your offer.\n• Observation: The creators who grow fastest treat comments like real conversations.",
            },
          ],
          operatingModels: [
            {
              id: "fs-model-hooks",
              title: "Five Hook Frameworks Operating Model",
              subtitle: "Rotate five clear opening structures under 20 words to earn the next second",
              layout: "flow",
              steps: [
                { label: "Problem", detail: "Exact bottleneck" },
                { label: "Contrarian", detail: "Challenge myth" },
                { label: "Story", detail: "Real turning point" },
                { label: "Curiosity", detail: "Concrete insight" },
                { label: "Observation", detail: "Clear pattern" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-hooks",
              title: "Hook Blueprint (5 Frameworks)",
              subtitle: "Draft one strong hook under 20 words for each of the five frameworks",
              fields: [
                { id: "hk_problem", label: "1. Problem Hook", type: "text", placeholder: "Name the exact bottleneck..." },
                { id: "hk_contrarian", label: "2. Contrarian Hook", type: "text", placeholder: "Challenge a common myth..." },
                { id: "hk_story", label: "3. Story Hook", type: "text", placeholder: "Start in a real moment..." },
                { id: "hk_curiosity", label: "4. Curiosity Hook", type: "text", placeholder: "Preview a concrete insight..." },
                { id: "hk_observation", label: "5. Observation Hook", type: "text", placeholder: "Share a pattern you've noticed..." },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-08",
              number: 8,
              title: "Intelligence Accelerator #8 — 50-Hook Library Builder",
              roleTitle: "Hook Copywriter",
              promptText:
                "Using my Creator Context, 4 Content Pillars, and Hook Blueprint, write 50 crisp opening hooks—each strictly under 20 words—grouped evenly into the Five Hook Frameworks (10 Problem, 10 Contrarian, 10 Story, 10 Curiosity, 10 Observation). Keep the tone conversational, authoritative, and free of clickbait.",
              expectedOutputSummary: "50 concise, ready-to-use hooks under 20 words across all 5 hook frameworks.",
              sourcePages: [35],
            },
          ],
          actionSteps: [
            { id: "fs-p3o3-1", text: "Write one original hook for each of the 5 frameworks in your Hook Blueprint." },
            { id: "fs-p3o3-2", text: "Run Intelligence Accelerator #8 to generate your 50-hook library." },
            { id: "fs-p3o3-3", text: "Select 5 hooks to turn into full Threads posts this week." },
          ],
          keyTakeaways: [
            "Every hook should be concise, specific, and earned—never cheap clickbait.",
            "A saved Hook Library cuts content creation time dramatically.",
            "Capability Unlocked: Hook Library.",
          ],
          capabilityUnlocked: "Hook Library",
          appActions: [
            {
              label: "Draft Posts in Content Engine",
              description: "Pair your top hooks with ThreadsWorks Content Engine.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
        {
          id: "fs-p3-op4",
          code: "Phase 3 · Operation 4",
          title: "Create Conversations",
          subtitle: "Move beyond disappearing likes to thoughtful discussions that turn into customers",
          sourcePages: [35, 36, 37, 38],
          estimatedMinutes: 18,
          introduction:
            "Likes disappear in seconds. Comments create real relationships. When your posts spark thoughtful replies, you discover exact buyer problems in real time and open natural pathways to helping them.",
          learningObjectives: [
            "Follow the Observation → Question → Discussion → Discovery → Relationship → Customer sequence.",
            "Draft five genuine conversation-starting posts without resorting to generic engagement bait.",
            "Generate 20 thoughtful conversation prompts using Intelligence Accelerator #9.",
          ],
          coreSections: [
            {
              heading: "Likes Disappear, Comments Create Relationships",
              paragraphs: [
                "A post that sparks 10 real replies from your target buyers is far more valuable to your business than 500 silent likes. Pair a clear observation with one specific, respectful question that invites people to share their real experience.",
              ],
            },
          ],
          keyPrinciples: [
            "Conversations are the direct bridge between public content and paying customers.",
            "Never use cheap engagement bait—ask thoughtful questions rooted in real observations.",
            "Every comment is an opportunity for genuine discovery.",
          ],
          practicalExamples: [
            {
              title: "Three Conversation-Starting Post Examples",
              content:
                '1. "What is the hardest part about turning your ideas into a clear offer right now?"\n2. "If you could solve one bottleneck in your creator business this week, what would it be?"\n3. "What made you trust the very first digital creator you ever bought from?"',
            },
          ],
          operatingModels: [
            {
              id: "fs-model-conversations",
              title: "Conversation-to-Customer Operating Model",
              layout: "flow",
              steps: [
                { label: "Observation" },
                { label: "Question" },
                { label: "Discussion" },
                { label: "Discovery" },
                { label: "Relationship" },
                { label: "Customer" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-conversations",
              title: "Conversation Blueprint (5 Conversation Starters)",
              subtitle: "Write five authentic conversation-starting posts for your ideal audience",
              fields: [
                { id: "conv_1", label: "Conversation Starter 1", type: "textarea" },
                { id: "conv_2", label: "Conversation Starter 2", type: "textarea" },
                { id: "conv_3", label: "Conversation Starter 3", type: "textarea" },
                { id: "conv_4", label: "Conversation Starter 4", type: "textarea" },
                { id: "conv_5", label: "Conversation Starter 5", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-09",
              number: 9,
              title: "Intelligence Accelerator #9 — 20 Conversation Posts",
              roleTitle: "Community Conversation Strategist",
              promptText:
                "Write 20 thoughtful conversation-starting posts tailored to my ideal customer and niche. Each post should pair a sharp observation with one natural, open-ended question that reveals buyer needs and invites real discussion. Do not use generic engagement bait or cliché prompts like 'Drop a fire emoji'.",
              expectedOutputSummary: "20 natural, high-signal conversation posts designed to spark authentic replies.",
              sourcePages: [38],
            },
          ],
          actionSteps: [
            { id: "fs-p3o4-1", text: "Write 5 genuine conversation starters in your Conversation Blueprint." },
            { id: "fs-p3o4-2", text: "Run Intelligence Accelerator #9 to expand your conversation bank to 20 posts." },
            { id: "fs-p3o4-3", text: "Publish one conversation post today and reply thoughtfully to every response." },
          ],
          keyTakeaways: [
            "Comments build trust and reveal buyer needs far faster than silent likes.",
            "Observation + thoughtful question consistently opens real conversations.",
            "Capability Unlocked: Conversation Framework.",
          ],
          capabilityUnlocked: "Conversation Framework",
          appActions: [
            {
              label: "Publish Conversation Post",
              description: "Draft and publish a conversation starter in ThreadsWorks Content Engine.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
        {
          id: "fs-p3-op5",
          code: "Phase 3 · Operation 5",
          title: "Build Your Weekly Publishing System & Content Command Center",
          subtitle: "Install the 7-day Weekly Publishing Framework™ and lock in your Content Engine",
          sourcePages: [38, 39, 40, 41, 42],
          estimatedMinutes: 22,
          introduction:
            "Consistency becomes effortless when every day of the week already has a clear creative assignment. Install the Weekly Publishing Framework™ and unify your entire attraction strategy inside the Content Command Center.",
          learningObjectives: [
            "Map your week to the 7-day Weekly Publishing Framework™.",
            "Generate a complete 30-day content calendar using Intelligence Accelerator #10.",
            "Complete your Content Command Center and unlock your Content Engine.",
          ],
          coreSections: [
            {
              heading: "The Weekly Publishing Framework™",
              paragraphs: [
                "Assign each day of the week a clear strategic purpose so you balance education, authenticity, engagement, authority, and offer visibility automatically:",
              ],
              bullets: [
                "Monday: Teach — Deliver a clear, actionable lesson.",
                "Tuesday: Story — Share a real personal moment or lesson learned.",
                "Wednesday: Conversation — Ask a thoughtful question to spark dialogue.",
                "Thursday: Authority — Share a framework, insight, or principled stance.",
                "Friday: Offer — Present how your offer helps and invite interested readers.",
                "Saturday: Behind The Scenes — Show your real process, work, or building in progress.",
                "Sunday: Reflection — Share a candid weekly lesson or perspective.",
              ],
            },
          ],
          keyPrinciples: [
            "Pre-assigned daily themes eliminate decision fatigue.",
            "Including Friday Offer posts ensures your audience actually knows how to buy from you.",
            "A 30-day publishing calendar turns consistency from willpower into logistics.",
          ],
          operatingModels: [
            {
              id: "fs-model-weekly-publishing",
              title: "Weekly Publishing Framework™",
              subtitle: "Seven clear daily assignments that build trust and conversions every week",
              layout: "weekly",
              steps: [
                { label: "Monday", detail: "Teach" },
                { label: "Tuesday", detail: "Story" },
                { label: "Wednesday", detail: "Conversation" },
                { label: "Thursday", detail: "Authority" },
                { label: "Friday", detail: "Offer" },
                { label: "Saturday", detail: "Behind The Scenes" },
                { label: "Sunday", detail: "Reflection" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-weekly-blueprint",
              title: "Weekly Blueprint (7-Day Plan)",
              subtitle: "Assign a concrete post topic to each day of your upcoming week",
              fields: [
                { id: "wk_mon", label: "Monday — Teach", type: "text", placeholder: "Lesson topic..." },
                { id: "wk_tue", label: "Tuesday — Story", type: "text", placeholder: "Story angle..." },
                { id: "wk_wed", label: "Wednesday — Conversation", type: "text", placeholder: "Question to spark dialogue..." },
                { id: "wk_thu", label: "Thursday — Authority", type: "text", placeholder: "Framework or insight..." },
                { id: "wk_fri", label: "Friday — Offer", type: "text", placeholder: "Offer invitation angle..." },
                { id: "wk_sat", label: "Saturday — Behind The Scenes", type: "text", placeholder: "What you're building..." },
                { id: "wk_sun", label: "Sunday — Reflection", type: "text", placeholder: "Weekly takeaway..." },
              ],
            },
            {
              id: "fs-wb-content-cc",
              title: "Content Command Center (Phase 3 Master Summary)",
              subtitle: "Summarize your complete Content Engine configuration",
              fields: [
                { id: "ccc_pillars", label: "1. My 4 Core Content Pillars", type: "textarea" },
                { id: "ccc_schedule", label: "2. My Weekly Publishing Schedule & Time Slot", type: "text" },
                { id: "ccc_top_hooks", label: "3. My Top 3 Proven Hook Angles", type: "textarea" },
                { id: "ccc_conversation_goal", label: "4. Weekly Conversation Target (Comments & Replies)", type: "text", placeholder: "e.g., 35+ meaningful conversations/week" },
                { id: "ccc_offer_cadence", label: "5. Weekly Offer Visibility Plan", type: "text", placeholder: "e.g., Every Friday + pinned post + natural replies" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-10",
              number: 10,
              title: "Intelligence Accelerator #10 — 30-Day Content Calendar",
              roleTitle: "Content Calendar Architect",
              promptText:
                "Build a complete 30-day content calendar using my Creator Context, 4 Content Pillars, Offer, and the exact Weekly Publishing Framework™ (Monday: Teach, Tuesday: Story, Wednesday: Conversation, Thursday: Authority, Friday: Offer, Saturday: Behind The Scenes, Sunday: Reflection). For each day (Day 1 to Day 30), provide the theme, pillar, concise hook, and core post angle.",
              expectedOutputSummary: "A complete 30-day publishing calendar aligned to your pillars, offer, and 7-day weekly rhythm.",
              sourcePages: [40],
            },
          ],
          actionSteps: [
            { id: "fs-p3o5-1", text: "Fill in all 7 days of your Weekly Blueprint for the upcoming week." },
            { id: "fs-p3o5-2", text: "Run Intelligence Accelerator #10 to build your full 30-day calendar." },
            { id: "fs-p3o5-3", text: "Complete all 5 fields of your Content Command Center." },
            { id: "fs-p3o5-4", text: "Schedule at least your next 7 posts inside ThreadsWorks Calendar." },
            { id: "fs-p3o5-5", text: "Advance to Phase 4: Convert to turn engagement into paying customers." },
          ],
          keyTakeaways: [
            "The Weekly Publishing Framework™ turns consistency into an automatic schedule.",
            "Your Content Engine now connects pillars, hooks, conversations, and offer posts cleanly.",
            "Capability Unlocked: Content Engine Installed.",
          ],
          capabilityUnlocked: "Content Engine Installed",
          appActions: [
            {
              label: "Schedule Posts in Calendar",
              description: "Load your 7-day publishing plan into ThreadsWorks Calendar.",
              targetType: "workspace-tab",
              target: "calendar",
            },
            {
              label: "Generate Weekly Batch",
              description: "Create 4 or 7 posts at once inside ThreadsWorks Content Engine.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
      ],
    },

    // =========================================================================
    // PHASE 4: CONVERT (pp. 42-60)
    // =========================================================================
    {
      id: "fs-phase-4",
      number: 4,
      code: "Phase 4",
      phaseName: "Convert",
      title: "Phase 4: Convert",
      subtitle: "Transform conversations into customers ethically through discovery, trust, and clear invitations",
      sourcePages: [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60],
      lessons: [
        {
          id: "fs-p4-op1",
          code: "Phase 4 · Operation 1",
          title: "Start Better Conversations",
          subtitle: "Use the Five Discovery Questions to understand buyers before ever pitching",
          sourcePages: [42, 43, 44, 45, 46],
          estimatedMinutes: 20,
          introduction:
            "Ethical selling never feels pushy because it starts with genuine curiosity. Phase 4 begins by mastering natural conversations that uncover what someone is actually trying to achieve.",
          learningObjectives: [
            "Execute the 7-stage conversion flow: CONNECT → DISCOVER → UNDERSTAND → CLARIFY → HELP → FOLLOW UP → CUSTOMER.",
            "Use the Five Discovery Questions to surface real needs respectfully.",
            "Create 20 natural conversation starters with Intelligence Accelerator #11.",
          ],
          coreSections: [
            {
              heading: "The Five Discovery Questions",
              paragraphs: [
                "Great conversations uncover clarity instead of forcing a pitch. Guide respectful one-to-one discussions with five simple discovery questions:",
              ],
              bullets: [
                "1. What are you currently working on or building right now?",
                "2. What is the biggest bottleneck slowing you down at the moment?",
                "3. What have you already tried to solve it?",
                "4. What would success look like if you solved this over the next 30 to 90 days?",
                "5. Would it be helpful if I shared a practical way to tackle that?",
              ],
            },
          ],
          keyPrinciples: [
            "Seek to understand before seeking to sell.",
            "Good discovery questions make prospects feel heard, not pressured.",
            "Only invite someone to your offer when it genuinely fits their stated goal.",
          ],
          operatingModels: [
            {
              id: "fs-model-convert-conv",
              title: "Conversation Conversion Operating Model",
              layout: "flow",
              steps: [
                { label: "CONNECT" },
                { label: "DISCOVER" },
                { label: "UNDERSTAND" },
                { label: "CLARIFY" },
                { label: "HELP" },
                { label: "FOLLOW UP" },
                { label: "CUSTOMER" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-sales-conv",
              title: "Conversation Blueprint (5 Opening Questions)",
              subtitle: "Write 5 natural opening questions tailored to your niche and voice",
              fields: [
                { id: "sc_q1", label: "Opening Question 1 (Warm connection)", type: "text" },
                { id: "sc_q2", label: "Opening Question 2 (Current goal)", type: "text" },
                { id: "sc_q3", label: "Opening Question 3 (Main bottleneck)", type: "text" },
                { id: "sc_q4", label: "Opening Question 4 (Desired outcome)", type: "text" },
                { id: "sc_q5", label: "Opening Question 5 (Permission to help)", type: "text" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-11",
              number: 11,
              title: "Intelligence Accelerator #11 — Natural Sales Coach",
              roleTitle: "Sales Coach",
              promptText:
                "Act as a consultative, human-first sales coach. Using my Creator Context, Ideal Customer, and Offer, write 20 natural, pressure-free conversation starters and discovery transitions I can use when replying to comments or messages. Make every opener warm, curious, and completely free of manipulative sales scripts.",
              expectedOutputSummary: "20 authentic, non-pushy conversation starters and discovery transitions.",
              sourcePages: [45, 46],
            },
          ],
          actionSteps: [
            { id: "fs-p4o1-1", text: "Draft your 5 custom opening and discovery questions above." },
            { id: "fs-p4o1-2", text: "Run Intelligence Accelerator #11 and pick 5 openers that match your voice." },
            { id: "fs-p4o1-3", text: "Start 3 genuine discovery conversations with engaged readers this week." },
            { id: "fs-p4o1-4", text: "Log your active conversations cleanly inside SalesWorks CRM." },
          ],
          keyTakeaways: [
            "Discovery replaces awkward pitching with helpful clarity.",
            "Permission-based questions keep conversations respectful and effective.",
            "Capability Unlocked: Conversation System.",
          ],
          capabilityUnlocked: "Conversation System",
          appActions: [
            {
              label: "Track Conversations in SalesWorks",
              description: "Log warm inquiries and discovery notes inside SalesWorks CRM.",
              targetType: "app",
              target: "salesworks",
            },
          ],
        },
        {
          id: "fs-p4-op2",
          code: "Phase 4 · Operation 2",
          title: "Build Trust",
          subtitle: "Install the four trust builders so prospects feel safe buying from you",
          sourcePages: [46, 47, 48, 49],
          estimatedMinutes: 18,
          introduction:
            "Authority attracts attention, but trust earns customers. Before someone spends money with you—even $29—they need calm confidence that you are honest, capable, and genuinely invested in their outcome.",
          learningObjectives: [
            "Follow the visibility-to-customer trust progression.",
            "Audit your current credibility across all Four Trust Builders.",
            "Close your biggest trust gap with a 30-day credibility plan via Intelligence Accelerator #12.",
          ],
          coreSections: [
            {
              heading: "The Four Trust Builders",
              paragraphs: [
                "Trust is built intentionally through four concrete signals buyers look for:",
              ],
              bullets: [
                "Clarity — Straightforward communication with zero vague hype or hidden terms.",
                "Consistency — Showing up reliably with the same standards and values over time.",
                "Competence — Demonstrating practical mastery through useful teaching and real examples.",
                "Proof — Sharing honest results, work-in-progress examples, real feedback, and transparent case lessons.",
              ],
            },
          ],
          keyPrinciples: [
            "Authority attracts attention; trust converts attention into customers.",
            "Honesty and transparency build faster trust than inflated claims.",
            "Small, verifiable proof beats exaggerated promises every time.",
          ],
          operatingModels: [
            {
              id: "fs-model-trust",
              title: "Trust Operating Model",
              layout: "flow",
              steps: [
                { label: "VISIBILITY" },
                { label: "VALUE" },
                { label: "CONSISTENCY" },
                { label: "AUTHORITY" },
                { label: "PROOF" },
                { label: "TRUST" },
                { label: "CUSTOMER" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-trust-audit",
              title: "Trust Audit (4 Yes/No Checks)",
              subtitle: "Evaluate your current credibility signals honestly",
              fields: [
                { id: "ta_clarity", label: "1. Clarity: Can a new visitor immediately understand what I offer and who it helps?", type: "yesno" },
                { id: "ta_consistency", label: "2. Consistency: Have I published helpful, aligned content consistently over the last 30 days?", type: "yesno" },
                { id: "ta_competence", label: "3. Competence: Does my public content clearly prove I can solve the problem I promise to solve?", type: "yesno" },
                { id: "ta_proof", label: "4. Proof: Have I shared real examples, walkthroughs, behind-the-scenes proof, or honest feedback?", type: "yesno" },
                { id: "ta_gap_note", label: "Which single trust builder is my biggest opportunity to strengthen this month?", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-12",
              number: 12,
              title: "Intelligence Accelerator #12 — 30-Day Trust & Credibility Plan",
              roleTitle: "Trust & Credibility Advisor",
              promptText:
                "Review my Trust Audit results and Creator Context. Identify my single biggest trust gap across Clarity, Consistency, Competence, and Proof, and build a practical 30-day credibility plan with concrete, ethical proof assets and posts I can publish immediately—without exaggerating or fabricating testimonials.",
              expectedOutputSummary: "Clear diagnosis of your top trust gap plus an actionable, ethical 30-day credibility plan.",
              sourcePages: [48],
            },
          ],
          actionSteps: [
            { id: "fs-p4o2-1", text: "Complete all 4 Trust Audit Yes/No checks honestly." },
            { id: "fs-p4o2-2", text: "Run Intelligence Accelerator #12 to generate your 30-day credibility plan." },
            { id: "fs-p4o2-3", text: "Publish one behind-the-scenes or walkthrough proof post this week." },
          ],
          keyTakeaways: [
            "Trust grows systematically from Visibility → Value → Consistency → Authority → Proof.",
            "Transparent clarity and real examples outperform flashy hype.",
            "Capability Unlocked: Trust System.",
          ],
          capabilityUnlocked: "Trust System",
          appActions: [
            {
              label: "Organize Proof in ProofWorks",
              description: "Document verified examples, case notes, and customer feedback in ProofWorks.",
              targetType: "app",
              target: "proofworks",
            },
          ],
        },
        {
          id: "fs-p4-op3",
          code: "Phase 4 · Operation 3",
          title: "Present Your Offer",
          subtitle: "Extend confident, service-first invitations when your offer genuinely helps",
          sourcePages: [49, 50, 51],
          estimatedMinutes: 18,
          introduction:
            "Selling is serving. When you genuinely believe your offer helps someone solve a real problem faster and more cleanly, withholding your invitation does not help them—presenting it clearly and calmly does.",
          learningObjectives: [
            "Present your offer in four logical steps: PROBLEM → GOAL → SOLUTION → INVITATION.",
            "Draft a calm, conversational Offer Presentation Blueprint.",
            "Refine your invitation language using Intelligence Accelerator #13.",
          ],
          coreSections: [
            {
              heading: "Selling Is Serving",
              paragraphs: [
                "Great offer presentations are calm, clear, and pressure-free. Reflect the problem they shared, confirm the goal they want, explain how your solution bridges the gap, and offer a straightforward invitation with zero urgency tricks.",
              ],
            },
          ],
          keyPrinciples: [
            "Selling ethically is simply matching a clear solution to someone who wants that outcome.",
            "Keep invitations concise, calm, and completely free of manipulation.",
            "Always leave room for a comfortable 'Yes' or a respectful 'Not right now.'",
          ],
          practicalExamples: [
            {
              title: "Natural Offer Invitation Example (From First Sale™)",
              content:
                '"Based on what you shared about wanting a simple way to turn your posts into your first paying customers, I built a step-by-step operating guide that walks through positioning, offers, content, and conversations. Would you like me to send over the details so you can see if it fits?"',
            },
          ],
          operatingModels: [
            {
              id: "fs-model-present-offer",
              title: "Offer Presentation Model",
              layout: "flow",
              steps: [
                { label: "PROBLEM", detail: "Reflect their real bottleneck" },
                { label: "GOAL", detail: "Confirm desired outcome" },
                { label: "SOLUTION", detail: "Explain how your offer helps" },
                { label: "INVITATION", detail: "Calm, clear next step" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-offer-presentation",
              title: "Offer Presentation Blueprint",
              subtitle: "Draft your four-step service-first invitation",
              fields: [
                { id: "op_problem", label: "1. Problem (How I acknowledge their situation)", type: "textarea" },
                { id: "op_goal", label: "2. Desired Outcome (What they want to achieve)", type: "textarea" },
                { id: "op_solution", label: "3. Recommended Solution (How my offer helps)", type: "textarea" },
                { id: "op_invitation", label: "4. Invitation (Clear, pressure-free closing question)", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-13",
              number: 13,
              title: "Intelligence Accelerator #13 — Conversational Sales Message Rewriter",
              roleTitle: "Consultative Messaging Editor",
              promptText:
                "Rewrite my Offer Presentation Blueprint (Problem, Desired Outcome, Recommended Solution, Invitation) into 3 crisp, natural sales messages—one for a direct message/email, one for a comment reply, and one for a short social post—so they sound confident, genuinely helpful, and conversational rather than pushy or scripted.",
              expectedOutputSummary: "3 calm, helpful offer invitation drafts for DM/email, replies, and public posts.",
              sourcePages: [51],
            },
          ],
          actionSteps: [
            { id: "fs-p4o3-1", text: "Complete all 4 steps of your Offer Presentation Blueprint." },
            { id: "fs-p4o3-2", text: "Run Intelligence Accelerator #13 to polish your message in your natural tone." },
            { id: "fs-p4o3-3", text: "Extend at least one respectful, permission-based offer invitation this week." },
          ],
          keyTakeaways: [
            "Selling is serving when your offer solves a real problem.",
            "PROBLEM → GOAL → SOLUTION → INVITATION keeps every sales message clean.",
            "Capability Unlocked: Sales Message.",
          ],
          capabilityUnlocked: "Sales Message",
          appActions: [
            {
              label: "Refine Sales Flow in SalesWorks",
              description: "Save your offer invitations and active deals in SalesWorks.",
              targetType: "app",
              target: "salesworks",
            },
          ],
        },
        {
          id: "fs-p4-op4",
          code: "Phase 4 · Operation 4",
          title: "Navigate Objections",
          subtitle: "Treat hesitation with calm empathy to help buyers reach a clear decision",
          sourcePages: [51, 52, 53, 54],
          estimatedMinutes: 18,
          introduction:
            "Objections are rarely personal rejections—they simply reveal uncertainty. When you listen calmly instead of arguing or defending, you help prospects clarify whether the offer truly serves them.",
          learningObjectives: [
            "Apply the 5-step objection model: LISTEN → ACKNOWLEDGE → UNDERSTAND → RESPOND → CONFIRM.",
            "Prepare respectful responses for the four most common objections: Time, Money, Uncertainty, and Decision.",
            "Refine your objection responses with Intelligence Accelerator #14.",
          ],
          coreSections: [
            {
              heading: "Four Common Objections & Better Responses",
              paragraphs: [
                "Almost every hesitation falls into four understandable buckets: Time ('I'm too busy right now'), Money ('I'm not sure about the budget'), Uncertainty ('Will this actually work for me?'), and Decision ('I need to think about it').",
                "Better responses never argue or guilt-trip:",
              ],
              bullets: [
                '"That makes complete sense—what part feels like the biggest question right now?"',
                '"No rush at all. Would it help if I showed you how much time it actually takes each week?"',
                '"Totally fair to think it over. Would you like me to check back in a few days, or leave it with you?"',
              ],
            },
          ],
          keyPrinciples: [
            "Objections reveal unanswered questions—never treat them as hostility.",
            "Listen and acknowledge before responding.",
            "Respecting a 'No' or 'Not yet' preserves long-term trust and future referrals.",
          ],
          operatingModels: [
            {
              id: "fs-model-objections",
              title: "Objection Navigation Model",
              layout: "flow",
              steps: [
                { label: "LISTEN" },
                { label: "ACKNOWLEDGE" },
                { label: "UNDERSTAND" },
                { label: "RESPOND" },
                { label: "CONFIRM" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-objections",
              title: "Objection Blueprint",
              subtitle: "Prepare calm, honest responses for all four core buyer concerns",
              fields: [
                { id: "obj_time", label: "1. Time Concern ('I don't have time right now')", type: "textarea" },
                { id: "obj_money", label: "2. Money Concern ('I need to watch my budget')", type: "textarea" },
                { id: "obj_uncertainty", label: "3. Uncertainty Concern ('Will this work for my situation?')", type: "textarea" },
                { id: "obj_decision", label: "4. Decision Concern ('I need to think about it')", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-14",
              number: 14,
              title: "Intelligence Accelerator #14 — Empathetic Objection Strategist",
              roleTitle: "Consultative Sales Advisor",
              promptText:
                "Using my Offer, Ideal Customer, and Objection Blueprint, craft thoughtful, respectful responses for each of the four common buyer objections (Time, Money, Uncertainty, Decision) following the LISTEN → ACKNOWLEDGE → UNDERSTAND → RESPOND → CONFIRM model. Zero manipulation, zero fake scarcity—focus purely on clarity and helping the buyer make the right decision.",
              expectedOutputSummary: "Calm, ethical response frameworks for Time, Money, Uncertainty, and Decision objections.",
              sourcePages: [53],
            },
          ],
          actionSteps: [
            { id: "fs-p4o4-1", text: "Draft your honest responses for Time, Money, Uncertainty, and Decision." },
            { id: "fs-p4o4-2", text: "Run Intelligence Accelerator #14 to refine your phrasing." },
            { id: "fs-p4o4-3", text: "Practice listening and acknowledging first in your next real prospect exchange." },
          ],
          keyTakeaways: [
            "Objections are simply requests for clarity and reassurance.",
            "LISTEN → ACKNOWLEDGE → UNDERSTAND → RESPOND → CONFIRM keeps trust intact.",
            "Capability Unlocked: Objection Framework.",
          ],
          capabilityUnlocked: "Objection Framework",
          appActions: [
            {
              label: "Log Buyer Questions in SalesWorks",
              description: "Capture real buyer objections in SalesWorks to sharpen future posts and offers.",
              targetType: "app",
              target: "salesworks",
            },
          ],
        },
        {
          id: "fs-p4-op5",
          code: "Phase 4 · Operation 5",
          title: "Follow Up Professionally",
          subtitle: "Turn thoughtful, value-led follow-ups into one of your highest-trust growth habits",
          sourcePages: [54, 55, 56],
          estimatedMinutes: 16,
          introduction:
            "Most creators stop after a single message because they worry about bothering people. Yet busy prospects often forget to reply even when they are genuinely interested. Persistence paired with value feels helpful, never pushy.",
          learningObjectives: [
            "Execute the CONVERSATION → VALUE → CHECK IN → HELP → CUSTOMER follow-up flow.",
            "Write natural Day One, Three Days Later, and One Week Later follow-up templates.",
            "Generate 10 relationship-building follow-up messages using Intelligence Accelerator #15.",
          ],
          coreSections: [
            {
              heading: "Persistence With Value Feels Helpful",
              paragraphs: [
                "Follow-up does not mean asking 'Did you buy yet?' five times in a row. Check in warmly, share a helpful tip or answer a question, and make it easy for them to reply whenever the timing is right.",
              ],
            },
          ],
          keyPrinciples: [
            "Busy people appreciate kind, low-pressure reminders paired with genuine help.",
            "Follow up on Day One, Three Days Later, and One Week Later with fresh clarity.",
            "Keep every check-in short, human, and easy to answer.",
          ],
          practicalExamples: [
            {
              title: "Three Follow-Up Examples (From First Sale™)",
              content:
                '• Day One: "Really enjoyed our chat earlier—here is that quick resource/link I mentioned so you have it handy."\n• Three Days Later: "Hey [Name], wanted to share one quick thought on [their bottleneck]—hope your week is going well. Any questions on what I sent over?"\n• One Week Later: "Checking in one last time on [goal]—no pressure at all if timing shifted, just happy to help whenever you are ready."',
            },
          ],
          operatingModels: [
            {
              id: "fs-model-followup",
              title: "Professional Follow-Up Model",
              layout: "flow",
              steps: [
                { label: "CONVERSATION" },
                { label: "VALUE" },
                { label: "CHECK IN" },
                { label: "HELP" },
                { label: "CUSTOMER" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-followup",
              title: "Follow-Up Blueprint",
              subtitle: "Draft your exact Day One, Three Days Later, and One Week Later check-ins",
              fields: [
                { id: "fu_day1", label: "Day One Follow-Up", type: "textarea" },
                { id: "fu_day3", label: "Three Days Later Follow-Up", type: "textarea" },
                { id: "fu_week1", label: "One Week Later Follow-Up", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-15",
              number: 15,
              title: "Intelligence Accelerator #15 — 10 Relationship Follow-Up Messages",
              roleTitle: "Relationship Follow-Up Coach",
              promptText:
                "Using my Creator Context, Offer, and Follow-Up Blueprint, write 10 short, relationship-building follow-up messages across Day 1, Day 3, Week 1, and Month 1 check-ins. Each message must feel genuinely helpful, add brief value or clarity, and keep zero pressure on the recipient.",
              expectedOutputSummary: "10 warm, value-first follow-up messages ready for real prospect conversations.",
              sourcePages: [56],
            },
          ],
          actionSteps: [
            { id: "fs-p4o5-1", text: "Draft your Day One, Three Days Later, and One Week Later follow-ups." },
            { id: "fs-p4o5-2", text: "Run Intelligence Accelerator #15 to build your 10-message library." },
            { id: "fs-p4o5-3", text: "Send thoughtful follow-ups to every warm conversation currently open." },
          ],
          keyTakeaways: [
            "Most first sales happen in respectful follow-up, not on the first mention.",
            "Value-first check-ins strengthen relationships even when someone buys later.",
            "Capability Unlocked: Follow-Up System.",
          ],
          capabilityUnlocked: "Follow-Up System",
          appActions: [
            {
              label: "Manage Follow-Ups in SalesWorks",
              description: "Track follow-up reminders and next steps inside SalesWorks CRM.",
              targetType: "app",
              target: "salesworks",
            },
          ],
        },
        {
          id: "fs-p4-op6",
          code: "Phase 4 · Operation 6",
          title: "The Customer Acquisition System™ & Customer Command Center",
          subtitle: "Unify the end-to-end conversion loop and measure every stage honestly",
          sourcePages: [56, 57, 58, 59, 60],
          estimatedMinutes: 20,
          introduction:
            "When you connect Attention, Content, Conversation, Discovery, Trust, Offer, Decision, Customer, Proof, and Referral into one visible system, customer acquisition stops feeling like luck and becomes an observable process you can improve every week.",
          learningObjectives: [
            "Visualize the complete 10-stage Customer Acquisition System™.",
            "Track all nine conversion metrics and buyer insights inside the Customer Command Center.",
            "Complete the 6-item Phase 4 Action Plan to unlock your Customer Acquisition System™.",
          ],
          coreSections: [
            {
              heading: "Seeing the Whole Conversion Pipeline",
              paragraphs: [
                "Tracking conversations, discovery chats, offers made, follow-ups sent, customers, revenue, top objections, common questions, and your biggest opportunity shows you precisely which single lever will produce your next customer.",
              ],
            },
          ],
          keyPrinciples: [
            "Customer acquisition is a visible 10-step chain, never a black box.",
            "Recording real objections and frequent questions fuels next week's highest-converting posts.",
            "Delivering great outcomes turns every first customer into verified proof and referrals.",
          ],
          operatingModels: [
            {
              id: "fs-model-acquisition",
              title: "The Customer Acquisition System™",
              subtitle: "Complete 10-stage pipeline from public attention to customer referrals",
              layout: "flow",
              steps: [
                { label: "ATTENTION" },
                { label: "CONTENT" },
                { label: "CONVERSATION" },
                { label: "DISCOVERY" },
                { label: "TRUST" },
                { label: "OFFER" },
                { label: "DECISION" },
                { label: "CUSTOMER" },
                { label: "PROOF" },
                { label: "REFERRAL" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-customer-cc",
              title: "Customer Command Center",
              subtitle: "Log your real conversion metrics and buyer insights from Phase 4",
              fields: [
                { id: "cucc_conversations", label: "1. Conversations Started", type: "number", placeholder: "0" },
                { id: "cucc_discovery", label: "2. Discovery Conversations", type: "number", placeholder: "0" },
                { id: "cucc_offers", label: "3. Offers Made", type: "number", placeholder: "0" },
                { id: "cucc_followups", label: "4. Follow-Ups Sent", type: "number", placeholder: "0" },
                { id: "cucc_customers", label: "5. Customers", type: "number", placeholder: "0" },
                { id: "cucc_revenue", label: "6. Revenue ($)", type: "text", placeholder: "$0" },
                { id: "cucc_objection", label: "7. Largest Objection Heard", type: "textarea" },
                { id: "cucc_question", label: "8. Most Common Question Asked", type: "textarea" },
                { id: "cucc_opportunity", label: "9. Biggest Opportunity Spotted", type: "textarea" },
              ],
            },
          ],
          actionSteps: [
            { id: "fs-p4o6-1", text: "Record your current conversion numbers across all 9 Customer Command Center fields." },
            { id: "fs-p4o6-2", text: "Start at least 5 genuine conversations this week using your discovery questions." },
            { id: "fs-p4o6-3", text: "Extend clear, respectful offer invitations when there is a real fit." },
            { id: "fs-p4o6-4", text: "Send timely value-first follow-ups to every warm prospect." },
            { id: "fs-p4o6-5", text: "Prepare smooth customer onboarding in DeliveryWorks and revenue logging in FinanceWorks." },
            { id: "fs-p4o6-6", text: "Move to Phase 5: Operate to install your daily, weekly, and 30-day operating system." },
          ],
          keyTakeaways: [
            "Every stage of conversion can be measured, learned from, and steadily improved.",
            "Your first customer unlocks Proof and Referral momentum.",
            "Capability Unlocked: Customer Acquisition System™.",
          ],
          capabilityUnlocked: "Customer Acquisition System™",
          appActions: [
            {
              label: "Record Verified Sales in FinanceWorks",
              description: "Log real customer revenue and invoices cleanly inside FinanceWorks.",
              targetType: "app",
              target: "financeworks",
            },
            {
              label: "Prepare Onboarding in DeliveryWorks",
              description: "Set up smooth delivery and buyer checklists inside DeliveryWorks.",
              targetType: "app",
              target: "deliveryworks",
            },
          ],
        },
      ],
    },

    // =========================================================================
    // PHASE 5: OPERATE (pp. 60-79)
    // =========================================================================
    {
      id: "fs-phase-5",
      number: 5,
      code: "Phase 5",
      phaseName: "Operate",
      title: "Phase 5: Operate",
      subtitle: "Build a business that runs on systems, not motivation",
      sourcePages: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79],
      lessons: [
        {
          id: "fs-p5-op1",
          code: "Phase 5 · Operation 1",
          title: "Install Your Daily Operating System™",
          subtitle: "Turn daily execution into an 8-step repeatable routine tracked by a simple scorecard",
          sourcePages: [60, 61, 62, 63, 64],
          estimatedMinutes: 20,
          introduction:
            "Motivation starts projects; systems build businesses. Phase 5 installs a calm, repeatable Daily Operating System™ so you know exactly what moves revenue forward every single day.",
          learningObjectives: [
            "Execute the 8-step Daily Operating System™: LEARN → CREATE → PUBLISH → CONNECT → FOLLOW UP → SELL → REFLECT → REPEAT.",
            "Complete your Daily Blueprint and Daily Scorecard.",
            "Prioritize your daily focus with Intelligence Accelerator #16.",
          ],
          coreSections: [
            {
              heading: "A Business That Runs on Systems, Not Motivation",
              paragraphs: [
                "When you wake up knowing the exact small actions that move your business forward—learning, creating, publishing, connecting, following up, inviting buyers, and reflecting—you stop wasting mental energy deciding what to do next.",
              ],
            },
          ],
          keyPrinciples: [
            "Systems protect your progress on low-energy days.",
            "Daily scorecards keep you focused on revenue-producing actions rather than busywork.",
            "Small daily loops repeated consistently create extraordinary 90-day results.",
          ],
          operatingModels: [
            {
              id: "fs-model-daily-os",
              title: "Daily Operating System™",
              layout: "flow",
              steps: [
                { label: "LEARN" },
                { label: "CREATE" },
                { label: "PUBLISH" },
                { label: "CONNECT" },
                { label: "FOLLOW UP" },
                { label: "SELL" },
                { label: "REFLECT" },
                { label: "REPEAT" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-daily-blueprint",
              title: "Daily Blueprint (7 Daily Standards)",
              subtitle: "Design your repeatable daily schedule across all seven actions",
              fields: [
                { id: "db_learn", label: "1. Learn (Time & focus)", type: "text", placeholder: "e.g., 15 min reading buyer questions or studying craft" },
                { id: "db_create", label: "2. Create (Daily content block)", type: "text", placeholder: "e.g., Draft 1 post aligned to weekly theme" },
                { id: "db_publish", label: "3. Publish (Publishing time)", type: "text", placeholder: "e.g., 8:30 AM daily" },
                { id: "db_connect", label: "4. Connect (Daily conversation target)", type: "text", placeholder: "e.g., 5 thoughtful replies/comments" },
                { id: "db_followup", label: "5. Follow Up (Check-in habit)", type: "text", placeholder: "e.g., 3 warm follow-ups" },
                { id: "db_sell", label: "6. Sell (Daily offer visibility / invitation)", type: "text", placeholder: "e.g., 1 natural offer invitation" },
                { id: "db_reflect", label: "7. Reflect (5-minute end-of-day note)", type: "text", placeholder: "What worked & what to improve tomorrow" },
              ],
            },
            {
              id: "fs-wb-daily-scorecard",
              title: "Daily Scorecard (8 Daily Metrics)",
              subtitle: "Log today's actual execution numbers",
              fields: [
                { id: "ds_date", label: "1. Date", type: "date" },
                { id: "ds_posts", label: "2. Posts Published Today", type: "number", placeholder: "1" },
                { id: "ds_conversations", label: "3. Conversations Started", type: "number", placeholder: "5" },
                { id: "ds_followups", label: "4. Follow-Ups Sent", type: "number", placeholder: "3" },
                { id: "ds_offers", label: "5. Offers Presented", type: "number", placeholder: "1" },
                { id: "ds_customers", label: "6. New Customers", type: "number", placeholder: "0" },
                { id: "ds_revenue", label: "7. Revenue Today ($)", type: "text", placeholder: "$0" },
                { id: "ds_lesson", label: "8. Key Lesson / Reflection Today", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-16",
              number: 16,
              title: "Intelligence Accelerator #16 — Daily Accountability Coach",
              roleTitle: "Daily Accountability Coach",
              promptText:
                "Act as my daily accountability coach. Based on my Daily Blueprint, Daily Scorecard, and current first-sale target, create a focused 60-minute daily priority checklist ranked in exact order of impact across Learn, Create, Publish, Connect, Follow Up, Sell, and Reflect—and tell me the top 2 distractions to eliminate today.",
              expectedOutputSummary: "A prioritized 60-minute daily execution checklist and distraction cut-list.",
              sourcePages: [64],
            },
          ],
          actionSteps: [
            { id: "fs-p5o1-1", text: "Design your realistic Daily Blueprint across all 7 habits." },
            { id: "fs-p5o1-2", text: "Fill out today's Daily Scorecard honestly." },
            { id: "fs-p5o1-3", text: "Run Intelligence Accelerator #16 to optimize your daily 60-minute block." },
          ],
          keyTakeaways: [
            "Your Daily Operating System™ removes guesswork and compounds effort.",
            "Scorecards keep daily attention locked on actions that lead to customers.",
            "Capability Unlocked: Daily Operating System.",
          ],
          capabilityUnlocked: "Daily Operating System",
          appActions: [
            {
              label: "Open ThreadsWorks Content Engine",
              description: "Execute your daily Create & Publish block right now.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
        {
          id: "fs-p5-op2",
          code: "Phase 5 · Operation 2",
          title: "Weekly Business Review",
          subtitle: "Measure, reflect, diagnose bottlenecks, and tighten execution every single week",
          sourcePages: [64, 65, 66, 67],
          estimatedMinutes: 18,
          introduction:
            "Without a weekly review, creators repeat the exact same week twelve times and wonder why nothing changes. Spending 30 focused minutes each week measuring and refining turns experience into accelerated skill.",
          learningObjectives: [
            "Run the 6-step Weekly Review loop: MEASURE → REFLECT → LEARN → IMPROVE → EXECUTE → REPEAT.",
            "Complete your Weekly Blueprint and 7-metric Weekly Business Dashboard.",
            "Identify your top weekly bottleneck and 3 concrete improvements with Intelligence Accelerator #17.",
          ],
          coreSections: [
            {
              heading: "Turning Raw Effort Into Deliberate Improvement",
              paragraphs: [
                "Look at your numbers calmly every week. Identify what created the strongest conversations, where prospects stalled, and which three concrete adjustments will make next week noticeably sharper.",
              ],
            },
          ],
          keyPrinciples: [
            "Unreviewed effort repeats mistakes; weekly reflection compounds mastery.",
            "Fix one clear bottleneck per week rather than overhauling everything at once.",
            "Track weekly outputs and conversions side by side.",
          ],
          operatingModels: [
            {
              id: "fs-model-weekly-review",
              title: "Weekly Review Operating Model",
              layout: "flow",
              steps: [
                { label: "MEASURE" },
                { label: "REFLECT" },
                { label: "LEARN" },
                { label: "IMPROVE" },
                { label: "EXECUTE" },
                { label: "REPEAT" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-weekly-rev",
              title: "Weekly Blueprint (6 Reflection Questions)",
              subtitle: "Complete your structured end-of-week debrief",
              fields: [
                { id: "wr_best_win", label: "1. Biggest win this week", type: "textarea" },
                { id: "wr_best_post", label: "2. Best-performing post or conversation and why", type: "textarea" },
                { id: "wr_bottleneck", label: "3. Where did momentum or conversions stall?", type: "textarea" },
                { id: "wr_learned", label: "4. Most important lesson learned about my audience", type: "textarea" },
                { id: "wr_improve", label: "5. Top 1–3 improvements for next week", type: "textarea" },
                { id: "wr_priority", label: "6. Single #1 priority for next week", type: "text" },
              ],
            },
            {
              id: "fs-wb-weekly-dash",
              title: "Weekly Business Dashboard (7 Metrics)",
              subtitle: "Summarize your weekly totals across content, conversations, and sales",
              fields: [
                { id: "wd_week_of", label: "1. Week Ending Date", type: "date" },
                { id: "wd_posts", label: "2. Total Posts Published", type: "number", placeholder: "7" },
                { id: "wd_conversations", label: "3. Total Conversations Started", type: "number", placeholder: "35" },
                { id: "wd_followups", label: "4. Total Follow-Ups Sent", type: "number", placeholder: "20" },
                { id: "wd_offers", label: "5. Total Offers Presented", type: "number", placeholder: "7" },
                { id: "wd_customers", label: "6. New Customers This Week", type: "number", placeholder: "0" },
                { id: "wd_revenue", label: "7. Weekly Revenue ($)", type: "text", placeholder: "$0" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-17",
              number: 17,
              title: "Intelligence Accelerator #17 — Weekly Bottleneck & Improvement Analyst",
              roleTitle: "Weekly Performance Analyst",
              promptText:
                "Analyze my Weekly Business Dashboard numbers and Weekly Blueprint reflections. Identify my single biggest performance bottleneck across publishing, conversations, follow-ups, offers, and closing, and give me 3 specific, practical improvements to implement next week.",
              expectedOutputSummary: "Clear bottleneck diagnosis and 3 high-leverage improvements for next week.",
              sourcePages: [67],
            },
          ],
          actionSteps: [
            { id: "fs-p5o2-1", text: "Fill out all 6 Weekly Blueprint reflections and all 7 Weekly Business Dashboard metrics." },
            { id: "fs-p5o2-2", text: "Run Intelligence Accelerator #17 to diagnose your top weekly bottleneck." },
            { id: "fs-p5o2-3", text: "Schedule a recurring 30-minute Weekly Business Review every Sunday or Friday." },
          ],
          keyTakeaways: [
            "Weekly reviews convert busy weeks into measurable skill gains.",
            "Focus on diagnosing one primary bottleneck at a time.",
            "Capability Unlocked: Weekly Review System.",
          ],
          capabilityUnlocked: "Weekly Review System",
          appActions: [
            {
              label: "Inspect Analytics",
              description: "Compare post reach and replies in ThreadsWorks Analytics during your weekly review.",
              targetType: "workspace-tab",
              target: "analytics",
            },
          ],
        },
        {
          id: "fs-p5-op3",
          code: "Phase 5 · Operation 3",
          title: "Build Momentum & The Thirty-Day Growth System",
          subtitle: "Execute 30 Posts, 150 Conversations, 90 Follow-Ups, and 30 Offers in four focused weeks",
          sourcePages: [67, 68, 69, 70],
          estimatedMinutes: 20,
          introduction:
            "Momentum is earned through clear, ambitious, achievable action targets. The Thirty-Day Growth System lays out exact monthly input benchmarks—30 posts, 150 conversations, 90 follow-ups, and 30 offers—organized across four structured weeks.",
          learningObjectives: [
            "Internalize the Momentum Chain: ACTION → RESULT → CONFIDENCE → CONSISTENCY → MOMENTUM → GROWTH.",
            "Set your concrete Thirty Day Blueprint targets.",
            "Commit to the 4-Week Monthly Challenge (Build, Create, Connect, Convert) and run Intelligence Accelerator #18.",
          ],
          coreSections: [
            {
              heading: "Four Focused Weeks to First-Sale Momentum",
              paragraphs: [
                "Break your 30-day sprint into four crisp weekly themes so every week builds on the last: Week One: Build (Positioning, Customer, Offer, Price), Week Two: Create (Pillars, Hooks, Content Engine), Week Three: Connect (Daily Conversations & Trust), and Week Four: Convert (Offers, Follow-Ups & First Customers).",
              ],
            },
          ],
          keyPrinciples: [
            "Action creates results; results create genuine confidence.",
            "Concrete 30-day input targets (30 posts, 150 conversations, 90 follow-ups, 30 offers) remove vagueness.",
            "Four weekly sprints turn a big monthly goal into manageable weekly milestones.",
          ],
          operatingModels: [
            {
              id: "fs-model-momentum",
              title: "Momentum Operating Model",
              layout: "flow",
              steps: [
                { label: "ACTION" },
                { label: "RESULT" },
                { label: "CONFIDENCE" },
                { label: "CONSISTENCY" },
                { label: "MOMENTUM" },
                { label: "GROWTH" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-30day-blueprint",
              title: "Thirty Day Blueprint & Monthly Challenge",
              subtitle: "Lock in your 30-day input benchmarks and track all four weekly sprints",
              fields: [
                { id: "td_rev_goal", label: "Monthly Revenue Goal ($)", type: "text", placeholder: "e.g., $250 or First Verified Sale" },
                { id: "td_posts", label: "Posts Target (Recommended: 30)", type: "number", placeholder: "30" },
                { id: "td_conversations", label: "Conversations Target (Recommended: 150)", type: "number", placeholder: "150" },
                { id: "td_followups", label: "Follow-Ups Target (Recommended: 90)", type: "number", placeholder: "90" },
                { id: "td_offers", label: "Offers Presented Target (Recommended: 30)", type: "number", placeholder: "30" },
                { id: "td_customers", label: "Target Customers This Month", type: "number", placeholder: "1+" },
                { id: "td_week1", label: "Monthly Challenge — Week One: Build (Positioning, Customer, Offer, Pricing complete)", type: "checkbox" },
                { id: "td_week2", label: "Monthly Challenge — Week Two: Create (Pillars, Hooks & Content Engine live)", type: "checkbox" },
                { id: "td_week3", label: "Monthly Challenge — Week Three: Connect (Daily conversations & trust assets active)", type: "checkbox" },
                { id: "td_week4", label: "Monthly Challenge — Week Four: Convert (Offer invitations & follow-ups executed)", type: "checkbox" },
                { id: "td_finished", label: "Monthly Challenge Finished — 30-Day Growth Sprint Complete!", type: "checkbox" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-18",
              number: 18,
              title: "Intelligence Accelerator #18 — Personalized 30-Day Execution Plan",
              roleTitle: "30-Day Growth Strategist",
              promptText:
                "Create a personalized 30-day execution plan mapped across Week One (Build), Week Two (Create), Week Three (Connect), and Week Four (Convert) using my Thirty Day Blueprint targets (30 posts, 150 conversations, 90 follow-ups, 30 offers) and my Creator Context. Provide concrete weekly milestones and daily pacing numbers.",
              expectedOutputSummary: "A tailored 4-week execution roadmap aligned to your 30-day input and revenue targets.",
              sourcePages: [70],
            },
          ],
          actionSteps: [
            { id: "fs-p5o3-1", text: "Set your concrete numbers in the Thirty Day Blueprint above." },
            { id: "fs-p5o3-2", text: "Run Intelligence Accelerator #18 to generate your 4-week sprint schedule." },
            { id: "fs-p5o3-3", text: "Check off each week of the Monthly Challenge as you complete it." },
          ],
          keyTakeaways: [
            "Confidence follows action—never wait to feel confident before executing.",
            "30 posts, 150 conversations, 90 follow-ups, and 30 offers create undeniable momentum.",
            "Capability Unlocked: Thirty Day Growth System.",
          ],
          capabilityUnlocked: "Thirty Day Growth System",
          appActions: [
            {
              label: "Manage Sprint in Shared Projects",
              description: "Create a 30-Day Growth Sprint project inside Shared Creator Projects.",
              targetType: "workspace-tab",
              target: "projects",
            },
          ],
        },
        {
          id: "fs-p5-op4",
          code: "Phase 5 · Operation 4",
          title: "Business Command Center™ & Monthly Dashboard",
          subtitle: "Track all 12 monthly business KPIs to pinpoint your exact path to higher revenue",
          sourcePages: [70, 71, 72, 73],
          estimatedMinutes: 18,
          introduction:
            "Real business operators manage by clean monthly visibility. Your Business Command Center™ and 12-field Monthly Dashboard connect audience attention straight through conversations, offers, customers, and verified revenue.",
          learningObjectives: [
            "Monitor the 8-stage Business Command Center™ flow.",
            "Record all 12 Monthly Dashboard metrics cleanly.",
            "Use Intelligence Accelerator #19 to identify your weakest conversion stage and clearest revenue path.",
          ],
          coreSections: [
            {
              heading: "Clarity Across Every Stage of Revenue",
              paragraphs: [
                "When you track followers gained, posts published, impressions/views, email subscribers, conversations, discovery chats, offers made, follow-ups, customers, revenue, conversion bottleneck, and next month's focus in one dashboard, growing your business becomes a calm analytical exercise.",
              ],
            },
          ],
          keyPrinciples: [
            "Measure the complete funnel from Attention to Revenue and Proof.",
            "Improving the single weakest stage lifts total business results faster than working harder elsewhere.",
            "Review your Monthly Dashboard once every 30 days without emotion.",
          ],
          operatingModels: [
            {
              id: "fs-model-biz-cc",
              title: "Business Command Center™ Flow",
              layout: "flow",
              steps: [
                { label: "ATTENTION" },
                { label: "CONVERSATIONS" },
                { label: "TRUST" },
                { label: "OFFERS" },
                { label: "CUSTOMERS" },
                { label: "REVENUE" },
                { label: "PROOF" },
                { label: "GROWTH" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-monthly-dashboard",
              title: "Monthly Dashboard (12 Fields)",
              subtitle: "Record your monthly operating totals and strategic focus",
              fields: [
                { id: "md_month", label: "1. Month / Year", type: "text", placeholder: "e.g., May 2026" },
                { id: "md_posts", label: "2. Posts Published", type: "number", placeholder: "0" },
                { id: "md_followers", label: "3. New Followers Gained", type: "number", placeholder: "0" },
                { id: "md_email", label: "4. New Email Subscribers", type: "number", placeholder: "0" },
                { id: "md_conversations", label: "5. Conversations Started", type: "number", placeholder: "0" },
                { id: "md_discovery", label: "6. Discovery Conversations", type: "number", placeholder: "0" },
                { id: "md_followups", label: "7. Follow-Ups Sent", type: "number", placeholder: "0" },
                { id: "md_offers", label: "8. Offers Presented", type: "number", placeholder: "0" },
                { id: "md_customers", label: "9. New Paying Customers", type: "number", placeholder: "0" },
                { id: "md_revenue", label: "10. Total Monthly Revenue ($)", type: "text", placeholder: "$0" },
                { id: "md_weakest", label: "11. Weakest Stage This Month", type: "text", placeholder: "e.g., Moving comments into discovery chats" },
                { id: "md_next_focus", label: "12. Primary Focus for Next Month", type: "textarea" },
              ],
            },
          ],
          intelligenceAccelerators: [
            {
              id: "fs-ia-19",
              number: 19,
              title: "Intelligence Accelerator #19 — Monthly Dashboard Revenue Advisor",
              roleTitle: "Executive Business Advisor",
              promptText:
                "Review my 12-field Monthly Dashboard data alongside my Offer and Creator Context. Pinpoint the single weakest stage in my Attention → Conversations → Trust → Offers → Customers → Revenue chain, explain the math of how fixing that stage lifts my revenue, and give me a clear 3-step action plan for next month.",
              expectedOutputSummary: "Clear funnel diagnosis showing your weakest stage and highest-leverage revenue path.",
              sourcePages: [73],
            },
          ],
          actionSteps: [
            { id: "fs-p5o4-1", text: "Populate all 12 fields of your Monthly Dashboard." },
            { id: "fs-p5o4-2", text: "Run Intelligence Accelerator #19 to identify your weakest stage and next revenue move." },
            { id: "fs-p5o4-3", text: "Sync verified customer sales cleanly inside FinanceWorks." },
          ],
          keyTakeaways: [
            "What gets measured monthly gets improved steadily.",
            "Fixing your single weakest stage unlocks compounding revenue growth.",
            "Capability Unlocked: Business Dashboard.",
          ],
          capabilityUnlocked: "Business Dashboard",
          appActions: [
            {
              label: "Review Revenue in FinanceWorks",
              description: "Check verified sales and revenue tracking inside FinanceWorks.",
              targetType: "app",
              target: "financeworks",
            },
          ],
        },
        {
          id: "fs-p5-op5",
          code: "Phase 5 · Operation 5",
          title: "The First Sale Operating System™, Final Blueprint & Final Commitment",
          subtitle: "Complete all 13 capabilities, sign your commitment, and launch your creator business",
          sourcePages: [73, 74, 75, 76, 77, 78, 79],
          estimatedMinutes: 25,
          introduction:
            "You have built every piece of The First Sale Operating System™—from Positioning and Offer through Content, Conversations, Trust, Customers, Proof, and Daily Operations. Now assemble your Final Blueprint, verify all 13 Capabilities Unlocked, and sign your personal commitment.",
          learningObjectives: [
            "Review the complete 12-stage First Sale Operating System™ end to end.",
            "Consolidate your entire creator business onto your 13-field Final Blueprint.",
            "Complete the Final Capability Review and sign your Final Commitment.",
          ],
          coreSections: [
            {
              heading: "Welcome To Human Intelligence Network",
              paragraphs: [
                "Operation Complete. Your Business Starts Now. Remember the Human Intelligence principle that carried you through every phase: tools and AI accelerate clarity, but consistent human execution, integrity, and service create every real customer.",
                "Completion of this course represents educational mastery of the First Sale™ operating manual. Real business outcomes come from executing your daily and weekly systems consistently.",
              ],
              callout: "Operation Complete. Your Business Starts Now. — Doug Key, Human Intelligence Network",
            },
          ],
          keyPrinciples: [
            "Every single stage connects: Positioning → Customer → Offer → Content → Conversations → Trust → Offers → Customers → Proof → Confidence → Consistency → Growth.",
            "All 13 capabilities work together as one unified business operating system.",
            "Signing a clear commitment turns study into action.",
          ],
          operatingModels: [
            {
              id: "fs-model-complete-os",
              title: "The First Sale Operating System™ (Complete 12-Stage System)",
              subtitle: "Your end-to-end creator business engine",
              layout: "flow",
              steps: [
                { label: "POSITIONING" },
                { label: "CUSTOMER" },
                { label: "OFFER" },
                { label: "CONTENT" },
                { label: "CONVERSATIONS" },
                { label: "TRUST" },
                { label: "OFFERS" },
                { label: "CUSTOMERS" },
                { label: "PROOF" },
                { label: "CONFIDENCE" },
                { label: "CONSISTENCY" },
                { label: "GROWTH" },
              ],
            },
          ],
          workbookExercises: [
            {
              id: "fs-wb-final-blueprint",
              title: "Final Blueprint (13 Master Business Fields)",
              subtitle: "Your complete one-page creator business specification",
              fields: [
                { id: "fin_positioning", label: "1. Positioning Statement", type: "textarea" },
                { id: "fin_customer", label: "2. Ideal Customer", type: "text" },
                { id: "fin_problem", label: "3. Core Problem Solved", type: "textarea" },
                { id: "fin_offer", label: "4. Core Offer", type: "text" },
                { id: "fin_transformation", label: "5. Clear Transformation", type: "textarea" },
                { id: "fin_price", label: "6. Validated Price", type: "text" },
                { id: "fin_pillars", label: "7. Four Content Pillars", type: "textarea" },
                { id: "fin_weekly_rhythm", label: "8. Weekly Publishing Rhythm", type: "text" },
                { id: "fin_conversation_system", label: "9. Primary Conversation & Discovery Approach", type: "textarea" },
                { id: "fin_offer_invitation", label: "10. Primary Offer Invitation & CTA", type: "textarea" },
                { id: "fin_daily_os", label: "11. Daily Operating System Block", type: "text" },
                { id: "fin_30day_target", label: "12. Next 30-Day Revenue & Action Target", type: "text" },
                { id: "fin_why", label: "13. My Guiding Purpose", type: "textarea" },
              ],
            },
            {
              id: "fs-wb-final-capabilities",
              title: "Final Capability Review (All 13 Capabilities Unlocked)",
              subtitle: "Verify each capability you have built across Phases 1 through 5",
              fields: [
                { id: "cap_01", label: "1. Business Foundation", type: "checkbox" },
                { id: "cap_02", label: "2. Professional Positioning Statement", type: "checkbox" },
                { id: "cap_03", label: "3. Customer Blueprint", type: "checkbox" },
                { id: "cap_04", label: "4. Sellable Offer", type: "checkbox" },
                { id: "cap_05", label: "5. Business Foundation Complete (Pricing & Business Command Center)", type: "checkbox" },
                { id: "cap_06", label: "6. Content Strategy & Pillars", type: "checkbox" },
                { id: "cap_07", label: "7. Hook Library & Conversation Framework", type: "checkbox" },
                { id: "cap_08", label: "8. Content Engine Installed", type: "checkbox" },
                { id: "cap_09", label: "9. Conversation & Trust Systems", type: "checkbox" },
                { id: "cap_10", label: "10. Sales Message, Objection & Follow-Up Frameworks", type: "checkbox" },
                { id: "cap_11", label: "11. Customer Acquisition System™", type: "checkbox" },
                { id: "cap_12", label: "12. Daily Operating System & Weekly Review System", type: "checkbox" },
                { id: "cap_13", label: "13. Thirty Day Growth System & Business Dashboard", type: "checkbox" },
              ],
            },
            {
              id: "fs-wb-final-commitment",
              title: "Final Commitment",
              subtitle: "Sign and date your personal execution commitment",
              instructions:
                "Commitment Statement: I commit to running The First Sale Operating System™ with consistency, honesty, and service—showing up daily to create value, build genuine conversations, present my offer clearly, review my data weekly, and keep improving until I earn and serve my customers.",
              fields: [
                { id: "fc_agree", label: "I formally accept and commit to executing this operating system consistently.", type: "checkbox" },
                { id: "fc_signature", label: "Signature (Your Full Name)", type: "text", placeholder: "Type your full name" },
                { id: "fc_date", label: "Date", type: "date" },
              ],
            },
          ],
          actionSteps: [
            { id: "fs-p5o5-1", text: "Complete all 13 fields of your Final Blueprint." },
            { id: "fs-p5o5-2", text: "Verify every capability in your 13-point Final Capability Review." },
            { id: "fs-p5o5-3", text: "Sign and date your Final Commitment." },
            { id: "fs-p5o5-4", text: "Mark this final lesson complete to unlock your Course Completion Certificate." },
            { id: "fs-p5o5-5", text: "Execute Day 1 of your First Sale Operating System™ inside ContentPaysUs." },
          ],
          keyTakeaways: [
            "You now have a complete, repeatable system turning content into paying customers.",
            "Operation Complete. Your Business Starts Now.",
            "Capability Unlocked: The First Sale Operating System™.",
          ],
          capabilityUnlocked: "The First Sale Operating System™",
          appActions: [
            {
              label: "Launch ContentPaysUs Workspace",
              description: "Put your complete First Sale Operating System™ into daily motion.",
              targetType: "route",
              target: "/workspace",
            },
            {
              label: "Open ThreadsWorks Content Engine",
              description: "Create and schedule your next wave of high-authority posts.",
              targetType: "workspace-tab",
              target: "engine",
            },
          ],
        },
      ],
    },
  ],
};
