# Generated text and clipboard review for #16

This review covers the 81 definitions in the tool registry at 79c2fee across 21 application IDs. The registry is an inventory. It cannot establish that all nested tools are exposed, authorized or working.

## Changes to review

- Article Studio now gives each repurposed card, series part and weekly draft its own selectable result. Writer and calendar actions remain separate.
- OfferWorks preserves the handoff close action and exposes a copyable preview. Collaboration invitations, ideas and suggested calls to action have individual controls.
- Public tools keep editable fields, character counts, plan export, save and scheduling. A shared control waits for clipboard completion before showing success or recording content_copied. It suppresses stale completions, supports retry and gives manual fallback guidance.
- The universal workspace already renders read-only text through FormattedResponse and CopyableResult. Keep its rich lists, tables, code, editors and copy-all/export actions. Keep community posts, support tickets, charts, media, account data and live form fields in their native controls. PR #213 separately addresses campaign and request generators.

## Remaining checks

Use an isolated signed-in fixture to inspect each available workflow below on narrow and wide screens in both themes. Compare clipboard contents with the raw output including line endings. Check denied access, keyboard navigation, individual results, aggregate copy, editing, save, scheduling and regeneration. Review specialized influencer messages, Growth Operator, the calendar and private profile exports separately. Do not treat the shared renderer as verification of a custom panel.

## Registry inventory

- **creatorworks** — brand_positioning (ai_generator), creator_bio_suite (ai_generator), audience_profile (ai_generator), voice_guidelines (ai_generator), value_proposition (ai_generator), origin_story (ai_generator), messaging_pillars (ai_generator), brand_manifesto (ai_generator), tagline_generator (ai_generator), visual_direction (ai_generator), niche_clarity (ai_generator)
- **demandworks** — problem_discovery (ai_generator), question_finder (ai_generator), opportunity_scorer (ai_generator), interview_script (ai_generator), validation_survey (ai_generator), research_report (ai_generator), competitor_gap_notes (ai_generator), live_market_scrape (ai_generator)
- **offerworks** — core_offer_builder (ai_generator), pricing_tiers (ai_generator), deliverables_stack (ai_generator), lead_magnet_designer (ai_generator), tripwire_offer (ai_generator), upsell_downsell (ai_generator), guarantee_terms (ai_generator), bonus_designer (ai_generator), offer_faq (ai_generator), bundle_architect (ai_generator), offer_comparison (ai_generator)
- **productworks** — ebook_generator (ai_generator), workbook_builder (ai_generator), checklist_template (ai_generator), course_outline (ai_generator), lesson_writer (ai_generator), storefront_copy (ai_generator)
- **topic-sniper** — topic_sniper_launcher (operational)
- **threadsworks** — threads_studio_launcher (operational)
- **contentworks** — content_strategy (ai_generator), content_pillars (ai_generator), topic_clusters (ai_generator), editorial_calendar (ai_generator), launch_campaign_plan (ai_generator), repurposing_blueprint (ai_generator), series_planner (ai_generator), hook_bank_planner (ai_generator), content_audit_brief (ai_generator), cta_bridge_library (ai_generator)
- **funnelworks** — funnel_map (ai_generator), landing_page_copy (ai_generator), welcome_email_sequence (ai_generator), creator_newsletter (ai_generator), link_in_bio_blueprint (ai_generator), outbound_email_broadcast (operational)
- **salesworks** — sales_page_copy (ai_generator), outreach_scripts (ai_generator), objection_guide (ai_generator), follow_up_emails (ai_generator), client_proposal (ai_generator)
- **storeworks** — storefront_bio_and_sections (ai_generator), live_marketplace_checkout (operational)
- **deliveryworks** — onboarding_sequence (ai_generator), feedback_collector (ai_generator), support_playbook (ai_generator)
- **communityworks** — community_challenge (ai_generator)
- **meetingworks** — meeting_summary_action_items (ai_generator), live_audio_video_room (operational)
- **proofworks** — case_study_builder (ai_generator), testimonial_request (ai_generator)
- **teamworks** — collaboration_proposal (ai_generator)
- **affiliateworks** — partner_swipe_kit (ai_generator)
- **growthworks** — experiment_planner (ai_generator), quarterly_goal_plan (ai_generator)
- **automationworks** — workflow_blueprint_drafter (ai_generator)
- **financeworks** — budget_forecast_model (ai_generator)
- **adsworks** — ad_copy_variations (ai_generator), video_ad_script (ai_generator), campaign_strategy_targeting (ai_generator), live_ad_account_launch (operational)
- **projectz** — business_scenario_sim (ai_generator), multi_agent_prototype (ai_generator)
