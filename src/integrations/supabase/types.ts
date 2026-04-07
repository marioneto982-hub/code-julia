export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      agreement_renegotiation_history: {
        Row: {
          amount_already_paid: number
          base_value: number
          created_at: string
          id: string
          new_agreement_id: string
          original_agreement_id: string
          renegotiated_by: string
          renegotiation_reason: string | null
          tenant_id: string
        }
        Insert: {
          amount_already_paid: number
          base_value: number
          created_at?: string
          id?: string
          new_agreement_id: string
          original_agreement_id: string
          renegotiated_by: string
          renegotiation_reason?: string | null
          tenant_id: string
        }
        Update: {
          amount_already_paid?: number
          base_value?: number
          created_at?: string
          id?: string
          new_agreement_id?: string
          original_agreement_id?: string
          renegotiated_by?: string
          renegotiation_reason?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agreement_renegotiation_history_new_agreement_id_fkey"
            columns: ["new_agreement_id"]
            isOneToOne: false
            referencedRelation: "negotiation_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agreement_renegotiation_history_original_agreement_id_fkey"
            columns: ["original_agreement_id"]
            isOneToOne: false
            referencedRelation: "negotiation_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agreement_renegotiation_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_actions: {
        Row: {
          case_id: string
          channel: string | null
          confidence_score: number | null
          created_at: string
          function_executed: string | null
          guardrails_checked: Json | null
          handoff_required: boolean | null
          handoff_trigger_id: string | null
          id: string
          inbound_message: string | null
          limits_checked: Json | null
          outbound_message: string | null
          policy_applied: Json | null
          resulting_interaction_id: string | null
          session_id: string
          tenant_id: string
          turn_number: number | null
        }
        Insert: {
          case_id: string
          channel?: string | null
          confidence_score?: number | null
          created_at?: string
          function_executed?: string | null
          guardrails_checked?: Json | null
          handoff_required?: boolean | null
          handoff_trigger_id?: string | null
          id?: string
          inbound_message?: string | null
          limits_checked?: Json | null
          outbound_message?: string | null
          policy_applied?: Json | null
          resulting_interaction_id?: string | null
          session_id: string
          tenant_id: string
          turn_number?: number | null
        }
        Update: {
          case_id?: string
          channel?: string | null
          confidence_score?: number | null
          created_at?: string
          function_executed?: string | null
          guardrails_checked?: Json | null
          handoff_required?: boolean | null
          handoff_trigger_id?: string | null
          id?: string
          inbound_message?: string | null
          limits_checked?: Json | null
          outbound_message?: string | null
          policy_applied?: Json | null
          resulting_interaction_id?: string | null
          session_id?: string
          tenant_id?: string
          turn_number?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_actions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_actions_resulting_interaction_id_fkey"
            columns: ["resulting_interaction_id"]
            isOneToOne: false
            referencedRelation: "case_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_actions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "ai_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_actions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_config: {
        Row: {
          agent_name: string
          ai_can_initiate: boolean | null
          allowed_channels: string[] | null
          allowed_stages: string[] | null
          auto_activate_for_new_cases: boolean | null
          base_prompt: string | null
          created_at: string
          id: string
          irritation_sensitivity:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          legal_risk_sensitivity:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          max_debt_value_for_ai: number | null
          max_discount_installment: number | null
          max_discount_upfront: number | null
          max_entry_days: number | null
          max_installments: number | null
          max_session_minutes: number | null
          max_turns_per_session: number | null
          max_turns_without_progress: number | null
          min_confidence_threshold: number | null
          never_do_list: string[] | null
          personality: Database["public"]["Enums"]["agent_personality"]
          status: Database["public"]["Enums"]["agent_status"] | null
          tenant_id: string
          updated_at: string
          updated_by: string | null
          wallet_scope: string[] | null
        }
        Insert: {
          agent_name?: string
          ai_can_initiate?: boolean | null
          allowed_channels?: string[] | null
          allowed_stages?: string[] | null
          auto_activate_for_new_cases?: boolean | null
          base_prompt?: string | null
          created_at?: string
          id?: string
          irritation_sensitivity?:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          legal_risk_sensitivity?:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          max_debt_value_for_ai?: number | null
          max_discount_installment?: number | null
          max_discount_upfront?: number | null
          max_entry_days?: number | null
          max_installments?: number | null
          max_session_minutes?: number | null
          max_turns_per_session?: number | null
          max_turns_without_progress?: number | null
          min_confidence_threshold?: number | null
          never_do_list?: string[] | null
          personality?: Database["public"]["Enums"]["agent_personality"]
          status?: Database["public"]["Enums"]["agent_status"] | null
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
          wallet_scope?: string[] | null
        }
        Update: {
          agent_name?: string
          ai_can_initiate?: boolean | null
          allowed_channels?: string[] | null
          allowed_stages?: string[] | null
          auto_activate_for_new_cases?: boolean | null
          base_prompt?: string | null
          created_at?: string
          id?: string
          irritation_sensitivity?:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          legal_risk_sensitivity?:
            | Database["public"]["Enums"]["sensitivity_level"]
            | null
          max_debt_value_for_ai?: number | null
          max_discount_installment?: number | null
          max_discount_upfront?: number | null
          max_entry_days?: number | null
          max_installments?: number | null
          max_session_minutes?: number | null
          max_turns_per_session?: number | null
          max_turns_without_progress?: number | null
          min_confidence_threshold?: number | null
          never_do_list?: string[] | null
          personality?: Database["public"]["Enums"]["agent_personality"]
          status?: Database["public"]["Enums"]["agent_status"] | null
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
          wallet_scope?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_debtor_memory: {
        Row: {
          behavioral_profile: string | null
          best_offer_accepted_percent: number | null
          company_id: string
          created_at: string
          debtor_id: string
          id: string
          key_facts: Json | null
          last_session_id: string | null
          last_session_summary: string | null
          last_updated_at: string
          negotiation_style: string | null
          preferred_channel: string | null
          preferred_contact_time: string | null
          promises_broken_count: number | null
          promises_kept_count: number | null
          total_sessions: number | null
          worst_rejection_notes: string | null
        }
        Insert: {
          behavioral_profile?: string | null
          best_offer_accepted_percent?: number | null
          company_id: string
          created_at?: string
          debtor_id: string
          id?: string
          key_facts?: Json | null
          last_session_id?: string | null
          last_session_summary?: string | null
          last_updated_at?: string
          negotiation_style?: string | null
          preferred_channel?: string | null
          preferred_contact_time?: string | null
          promises_broken_count?: number | null
          promises_kept_count?: number | null
          total_sessions?: number | null
          worst_rejection_notes?: string | null
        }
        Update: {
          behavioral_profile?: string | null
          best_offer_accepted_percent?: number | null
          company_id?: string
          created_at?: string
          debtor_id?: string
          id?: string
          key_facts?: Json | null
          last_session_id?: string | null
          last_session_summary?: string | null
          last_updated_at?: string
          negotiation_style?: string | null
          preferred_channel?: string | null
          preferred_contact_time?: string | null
          promises_broken_count?: number | null
          promises_kept_count?: number | null
          total_sessions?: number | null
          worst_rejection_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_debtor_memory_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_handoff_summaries: {
        Row: {
          ai_confidence_at_handoff: number | null
          assigned_to: string | null
          best_next_action: string | null
          case_id: string
          case_snapshot: Json | null
          conversation_summary: string | null
          created_at: string
          detected_objections: Json | null
          generated_at: string | null
          handoff_trigger: string | null
          handoff_trigger_excerpt: string | null
          human_status:
            | Database["public"]["Enums"]["human_handoff_status"]
            | null
          id: string
          offer_history: Json | null
          perceived_tone: Json | null
          promises_made: Json | null
          resolved_at: string | null
          risk_alerts: Json | null
          session_id: string
          tenant_id: string
        }
        Insert: {
          ai_confidence_at_handoff?: number | null
          assigned_to?: string | null
          best_next_action?: string | null
          case_id: string
          case_snapshot?: Json | null
          conversation_summary?: string | null
          created_at?: string
          detected_objections?: Json | null
          generated_at?: string | null
          handoff_trigger?: string | null
          handoff_trigger_excerpt?: string | null
          human_status?:
            | Database["public"]["Enums"]["human_handoff_status"]
            | null
          id?: string
          offer_history?: Json | null
          perceived_tone?: Json | null
          promises_made?: Json | null
          resolved_at?: string | null
          risk_alerts?: Json | null
          session_id: string
          tenant_id: string
        }
        Update: {
          ai_confidence_at_handoff?: number | null
          assigned_to?: string | null
          best_next_action?: string | null
          case_id?: string
          case_snapshot?: Json | null
          conversation_summary?: string | null
          created_at?: string
          detected_objections?: Json | null
          generated_at?: string | null
          handoff_trigger?: string | null
          handoff_trigger_excerpt?: string | null
          human_status?:
            | Database["public"]["Enums"]["human_handoff_status"]
            | null
          id?: string
          offer_history?: Json | null
          perceived_tone?: Json | null
          promises_made?: Json | null
          resolved_at?: string | null
          risk_alerts?: Json | null
          session_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_handoff_summaries_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_handoff_summaries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "ai_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_handoff_summaries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_message_classifications: {
        Row: {
          action_id: string
          case_id: string
          classification_model: string | null
          confidence_score: number | null
          created_at: string
          debtor_profile_update: string | null
          handoff_required: boolean | null
          handoff_trigger_id: string | null
          id: string
          intent: string | null
          key_phrases_detected: string[] | null
          raw_message: string | null
          sentiment: Database["public"]["Enums"]["ai_sentiment"] | null
          session_id: string
          suggested_response_path: string | null
          tenant_id: string
        }
        Insert: {
          action_id: string
          case_id: string
          classification_model?: string | null
          confidence_score?: number | null
          created_at?: string
          debtor_profile_update?: string | null
          handoff_required?: boolean | null
          handoff_trigger_id?: string | null
          id?: string
          intent?: string | null
          key_phrases_detected?: string[] | null
          raw_message?: string | null
          sentiment?: Database["public"]["Enums"]["ai_sentiment"] | null
          session_id: string
          suggested_response_path?: string | null
          tenant_id: string
        }
        Update: {
          action_id?: string
          case_id?: string
          classification_model?: string | null
          confidence_score?: number | null
          created_at?: string
          debtor_profile_update?: string | null
          handoff_required?: boolean | null
          handoff_trigger_id?: string | null
          id?: string
          intent?: string | null
          key_phrases_detected?: string[] | null
          raw_message?: string | null
          sentiment?: Database["public"]["Enums"]["ai_sentiment"] | null
          session_id?: string
          suggested_response_path?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_message_classifications_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_message_classifications_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_message_classifications_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "ai_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_message_classifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_offer_history: {
        Row: {
          case_id: string
          created_at: string
          debtor_response: Database["public"]["Enums"]["debtor_response"] | null
          discount_percent: number | null
          entry_days: number | null
          id: string
          installments: number | null
          offer_type: Database["public"]["Enums"]["offer_type"]
          offered_at: string | null
          offered_value: number
          session_id: string
          tenant_id: string
        }
        Insert: {
          case_id: string
          created_at?: string
          debtor_response?:
            | Database["public"]["Enums"]["debtor_response"]
            | null
          discount_percent?: number | null
          entry_days?: number | null
          id?: string
          installments?: number | null
          offer_type?: Database["public"]["Enums"]["offer_type"]
          offered_at?: string | null
          offered_value: number
          session_id: string
          tenant_id: string
        }
        Update: {
          case_id?: string
          created_at?: string
          debtor_response?:
            | Database["public"]["Enums"]["debtor_response"]
            | null
          discount_percent?: number | null
          entry_days?: number | null
          id?: string
          installments?: number | null
          offer_type?: Database["public"]["Enums"]["offer_type"]
          offered_at?: string | null
          offered_value?: number
          session_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_offer_history_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_offer_history_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "ai_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_offer_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_sessions: {
        Row: {
          case_id: string
          channel: Database["public"]["Enums"]["ai_session_channel"]
          cpf_confirmado: boolean
          created_at: string
          current_phase: number
          ended_at: string | null
          final_confidence_score: number | null
          handoff_summary_id: string | null
          handoff_trigger_id: string | null
          handoff_triggered: boolean | null
          id: string
          identidade_confirmada: boolean
          last_reactivation_at: string | null
          last_reactivation_reason: string | null
          negotiation_phase: number | null
          reactivation_blocked: boolean | null
          reactivation_count: number | null
          started_at: string
          status: Database["public"]["Enums"]["ai_session_status"]
          tenant_id: string
          total_turns: number | null
          turns_without_progress: number | null
        }
        Insert: {
          case_id: string
          channel?: Database["public"]["Enums"]["ai_session_channel"]
          cpf_confirmado?: boolean
          created_at?: string
          current_phase?: number
          ended_at?: string | null
          final_confidence_score?: number | null
          handoff_summary_id?: string | null
          handoff_trigger_id?: string | null
          handoff_triggered?: boolean | null
          id?: string
          identidade_confirmada?: boolean
          last_reactivation_at?: string | null
          last_reactivation_reason?: string | null
          negotiation_phase?: number | null
          reactivation_blocked?: boolean | null
          reactivation_count?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["ai_session_status"]
          tenant_id: string
          total_turns?: number | null
          turns_without_progress?: number | null
        }
        Update: {
          case_id?: string
          channel?: Database["public"]["Enums"]["ai_session_channel"]
          cpf_confirmado?: boolean
          created_at?: string
          current_phase?: number
          ended_at?: string | null
          final_confidence_score?: number | null
          handoff_summary_id?: string | null
          handoff_trigger_id?: string | null
          handoff_triggered?: boolean | null
          id?: string
          identidade_confirmada?: boolean
          last_reactivation_at?: string | null
          last_reactivation_reason?: string | null
          negotiation_phase?: number | null
          reactivation_blocked?: boolean | null
          reactivation_count?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["ai_session_status"]
          tenant_id?: string
          total_turns?: number | null
          turns_without_progress?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_sessions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          last_used_ip: string | null
          name: string
          permissions: string[]
          rate_limit_per_hour: number | null
          revoked_at: string | null
          revoked_by: string | null
          total_requests: number | null
          wallet_id: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          last_used_ip?: string | null
          name: string
          permissions?: string[]
          rate_limit_per_hour?: number | null
          revoked_at?: string | null
          revoked_by?: string | null
          total_requests?: number | null
          wallet_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          last_used_ip?: string | null
          name?: string
          permissions?: string[]
          rate_limit_per_hour?: number | null
          revoked_at?: string | null
          revoked_by?: string | null
          total_requests?: number | null
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      api_versions: {
        Row: {
          breaking_changes: string[] | null
          changelog: string
          created_at: string
          deprecated_at: string | null
          id: string
          status: string
          sunset_at: string | null
          version: string
        }
        Insert: {
          breaking_changes?: string[] | null
          changelog?: string
          created_at?: string
          deprecated_at?: string | null
          id?: string
          status?: string
          sunset_at?: string | null
          version: string
        }
        Update: {
          breaking_changes?: string[] | null
          changelog?: string
          created_at?: string
          deprecated_at?: string | null
          id?: string
          status?: string
          sunset_at?: string | null
          version?: string
        }
        Relationships: []
      }
      approval_events: {
        Row: {
          approval_id: string
          created_at: string
          description: string
          event_type: Database["public"]["Enums"]["approval_event_type"]
          id: string
          metadata: Json | null
          new_status: string | null
          performed_by: string | null
          performer_type: Database["public"]["Enums"]["approval_performer_type"]
          previous_status: string | null
          tenant_id: string
        }
        Insert: {
          approval_id: string
          created_at?: string
          description: string
          event_type: Database["public"]["Enums"]["approval_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["approval_performer_type"]
          previous_status?: string | null
          tenant_id: string
        }
        Update: {
          approval_id?: string
          created_at?: string
          description?: string
          event_type?: Database["public"]["Enums"]["approval_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["approval_performer_type"]
          previous_status?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_events_approval_id_fkey"
            columns: ["approval_id"]
            isOneToOne: false
            referencedRelation: "approval_requests_v2"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_policy_config: {
        Row: {
          approval_type: string
          auto_assign_to: string | null
          deadline_hours: number
          id: string
          min_authority_level: string
          notify_profiles: string[]
          on_expiry: Database["public"]["Enums"]["approval_expiry_action"]
          reminder_at_hours_remaining: number | null
          require_dual_approval: boolean | null
          tenant_id: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          approval_type: string
          auto_assign_to?: string | null
          deadline_hours?: number
          id?: string
          min_authority_level?: string
          notify_profiles?: string[]
          on_expiry?: Database["public"]["Enums"]["approval_expiry_action"]
          reminder_at_hours_remaining?: number | null
          require_dual_approval?: boolean | null
          tenant_id: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          approval_type?: string
          auto_assign_to?: string | null
          deadline_hours?: number
          id?: string
          min_authority_level?: string
          notify_profiles?: string[]
          on_expiry?: Database["public"]["Enums"]["approval_expiry_action"]
          reminder_at_hours_remaining?: number | null
          require_dual_approval?: boolean | null
          tenant_id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      approval_requests: {
        Row: {
          action: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_notes: string | null
          details: Json | null
          entity_id: string
          entity_type: string
          expires_at: string | null
          id: string
          requested_by: string
          status: Database["public"]["Enums"]["approval_status"] | null
          tenant_id: string
        }
        Insert: {
          action: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          details?: Json | null
          entity_id: string
          entity_type: string
          expires_at?: string | null
          id?: string
          requested_by: string
          status?: Database["public"]["Enums"]["approval_status"] | null
          tenant_id: string
        }
        Update: {
          action?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          details?: Json | null
          entity_id?: string
          entity_type?: string
          expires_at?: string | null
          id?: string
          requested_by?: string
          status?: Database["public"]["Enums"]["approval_status"] | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_requests_v2: {
        Row: {
          action_payload: Json
          adjustment_instructions: string | null
          approval_number: string
          approval_type: string
          assigned_approver_id: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          case_id: string
          case_snapshot: Json
          created_at: string
          deadline_at: string
          debtor_id: string
          decided_at: string | null
          decided_by: string | null
          decision: Database["public"]["Enums"]["approval_decision"] | null
          decision_justification: string | null
          executed_at: string | null
          execution_reference_id: string | null
          execution_reference_type: string | null
          execution_snapshot: Json | null
          expired_at: string | null
          id: string
          min_authority_level: string
          notification_sent_to: string[] | null
          policy_comparison: Json
          portfolio_id: string | null
          priority: Database["public"]["Enums"]["approval_priority"]
          reminder_sent_at: string | null
          requested_at: string
          requested_by: string
          resubmission_notes: string | null
          resubmitted_at: string | null
          risk_level: Database["public"]["Enums"]["approval_risk_level"]
          status: Database["public"]["Enums"]["approval_v2_status"]
          tenant_id: string
          updated_at: string
        }
        Insert: {
          action_payload?: Json
          adjustment_instructions?: string | null
          approval_number: string
          approval_type: string
          assigned_approver_id?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id: string
          case_snapshot?: Json
          created_at?: string
          deadline_at: string
          debtor_id: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approval_decision"] | null
          decision_justification?: string | null
          executed_at?: string | null
          execution_reference_id?: string | null
          execution_reference_type?: string | null
          execution_snapshot?: Json | null
          expired_at?: string | null
          id?: string
          min_authority_level?: string
          notification_sent_to?: string[] | null
          policy_comparison?: Json
          portfolio_id?: string | null
          priority?: Database["public"]["Enums"]["approval_priority"]
          reminder_sent_at?: string | null
          requested_at?: string
          requested_by: string
          resubmission_notes?: string | null
          resubmitted_at?: string | null
          risk_level?: Database["public"]["Enums"]["approval_risk_level"]
          status?: Database["public"]["Enums"]["approval_v2_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          action_payload?: Json
          adjustment_instructions?: string | null
          approval_number?: string
          approval_type?: string
          assigned_approver_id?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id?: string
          case_snapshot?: Json
          created_at?: string
          deadline_at?: string
          debtor_id?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approval_decision"] | null
          decision_justification?: string | null
          executed_at?: string | null
          execution_reference_id?: string | null
          execution_reference_type?: string | null
          execution_snapshot?: Json | null
          expired_at?: string | null
          id?: string
          min_authority_level?: string
          notification_sent_to?: string[] | null
          policy_comparison?: Json
          portfolio_id?: string | null
          priority?: Database["public"]["Enums"]["approval_priority"]
          reminder_sent_at?: string | null
          requested_at?: string
          requested_by?: string
          resubmission_notes?: string | null
          resubmitted_at?: string | null
          risk_level?: Database["public"]["Enums"]["approval_risk_level"]
          status?: Database["public"]["Enums"]["approval_v2_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      asaas_payment_installments: {
        Row: {
          acordo_id: string | null
          criado_em: string
          gateway_payment_id: string | null
          id: string
          numero_parcela: number
          pago_em: string | null
          payment_id: string
          status: string
          tenant_id: string
          valor: number
          vencimento: string
        }
        Insert: {
          acordo_id?: string | null
          criado_em?: string
          gateway_payment_id?: string | null
          id?: string
          numero_parcela: number
          pago_em?: string | null
          payment_id: string
          status?: string
          tenant_id: string
          valor: number
          vencimento: string
        }
        Update: {
          acordo_id?: string | null
          criado_em?: string
          gateway_payment_id?: string | null
          id?: string
          numero_parcela?: number
          pago_em?: string | null
          payment_id?: string
          status?: string
          tenant_id?: string
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "asaas_payment_installments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "asaas_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asaas_payment_installments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      asaas_payments: {
        Row: {
          acordo_id: string | null
          atualizado_em: string | null
          caso_id: string
          criado_em: string
          devedor_id: string
          gateway: string
          gateway_customer_id: string | null
          gateway_payment_id: string | null
          id: string
          link_pagamento: string | null
          numero_parcela: number | null
          pago_em: string | null
          pix_copia_cola: string | null
          pix_qr_code_url: string | null
          reminder_count: number
          status: string
          tenant_id: string
          tipo: string
          total_parcelas: number | null
          valor: number
          vencimento: string
        }
        Insert: {
          acordo_id?: string | null
          atualizado_em?: string | null
          caso_id: string
          criado_em?: string
          devedor_id: string
          gateway?: string
          gateway_customer_id?: string | null
          gateway_payment_id?: string | null
          id?: string
          link_pagamento?: string | null
          numero_parcela?: number | null
          pago_em?: string | null
          pix_copia_cola?: string | null
          pix_qr_code_url?: string | null
          reminder_count?: number
          status?: string
          tenant_id: string
          tipo?: string
          total_parcelas?: number | null
          valor: number
          vencimento: string
        }
        Update: {
          acordo_id?: string | null
          atualizado_em?: string | null
          caso_id?: string
          criado_em?: string
          devedor_id?: string
          gateway?: string
          gateway_customer_id?: string | null
          gateway_payment_id?: string | null
          id?: string
          link_pagamento?: string | null
          numero_parcela?: number | null
          pago_em?: string | null
          pix_copia_cola?: string | null
          pix_qr_code_url?: string | null
          reminder_count?: number
          status?: string
          tenant_id?: string
          tipo?: string
          total_parcelas?: number | null
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "asaas_payments_caso_id_fkey"
            columns: ["caso_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asaas_payments_devedor_id_fkey"
            columns: ["devedor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asaas_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          action_description: string | null
          actor_name: string | null
          actor_profile: string | null
          actor_type: string | null
          after_state: Json | null
          approval_id: string | null
          before_state: Json | null
          case_id: string | null
          case_number: string | null
          context: Json | null
          created_at: string
          criticality: string | null
          debtor_id: string | null
          debtor_name: string | null
          diff: Json | null
          entity_id: string | null
          entity_type: string
          event_category: string | null
          event_label: string | null
          id: string
          ip_address: string | null
          log_number: string | null
          new_value: Json | null
          occurred_at: string | null
          old_value: Json | null
          request_id: string | null
          session_id: string | null
          source: string | null
          target_entity_id: string | null
          target_entity_label: string | null
          target_entity_type: string | null
          tenant_id: string | null
          user_agent: string | null
          user_email: string | null
          user_id: string | null
          wallet_id: string | null
          wallet_name: string | null
        }
        Insert: {
          action: string
          action_description?: string | null
          actor_name?: string | null
          actor_profile?: string | null
          actor_type?: string | null
          after_state?: Json | null
          approval_id?: string | null
          before_state?: Json | null
          case_id?: string | null
          case_number?: string | null
          context?: Json | null
          created_at?: string
          criticality?: string | null
          debtor_id?: string | null
          debtor_name?: string | null
          diff?: Json | null
          entity_id?: string | null
          entity_type: string
          event_category?: string | null
          event_label?: string | null
          id?: string
          ip_address?: string | null
          log_number?: string | null
          new_value?: Json | null
          occurred_at?: string | null
          old_value?: Json | null
          request_id?: string | null
          session_id?: string | null
          source?: string | null
          target_entity_id?: string | null
          target_entity_label?: string | null
          target_entity_type?: string | null
          tenant_id?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          wallet_id?: string | null
          wallet_name?: string | null
        }
        Update: {
          action?: string
          action_description?: string | null
          actor_name?: string | null
          actor_profile?: string | null
          actor_type?: string | null
          after_state?: Json | null
          approval_id?: string | null
          before_state?: Json | null
          case_id?: string | null
          case_number?: string | null
          context?: Json | null
          created_at?: string
          criticality?: string | null
          debtor_id?: string | null
          debtor_name?: string | null
          diff?: Json | null
          entity_id?: string | null
          entity_type?: string
          event_category?: string | null
          event_label?: string | null
          id?: string
          ip_address?: string | null
          log_number?: string | null
          new_value?: Json | null
          occurred_at?: string | null
          old_value?: Json | null
          request_id?: string | null
          session_id?: string | null
          source?: string | null
          target_entity_id?: string | null
          target_entity_label?: string | null
          target_entity_type?: string | null
          tenant_id?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          wallet_id?: string | null
          wallet_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_blocks: {
        Row: {
          blocked_by: string | null
          channel: Database["public"]["Enums"]["block_channel"] | null
          created_at: string
          expires_at: string | null
          id: string
          reason: string
          removal_reason: string | null
          removed_at: string | null
          removed_by: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["block_target_type"]
          tenant_id: string
        }
        Insert: {
          blocked_by?: string | null
          channel?: Database["public"]["Enums"]["block_channel"] | null
          created_at?: string
          expires_at?: string | null
          id?: string
          reason: string
          removal_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["block_target_type"]
          tenant_id: string
        }
        Update: {
          blocked_by?: string | null
          channel?: Database["public"]["Enums"]["block_channel"] | null
          created_at?: string
          expires_at?: string | null
          id?: string
          reason?: string
          removal_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          target_id?: string
          target_type?: Database["public"]["Enums"]["block_target_type"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_blocks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_reconciliation_batches: {
        Row: {
          auto_confirmed_count: number
          bank_file_name: string
          bank_file_type: string
          company_id: string
          created_at: string
          divergent_count: number
          id: string
          matched_count: number
          processed_at: string | null
          processed_by: string
          status: string
          total_records: number
          total_value: number
          unmatched_count: number
        }
        Insert: {
          auto_confirmed_count?: number
          bank_file_name: string
          bank_file_type: string
          company_id: string
          created_at?: string
          divergent_count?: number
          id?: string
          matched_count?: number
          processed_at?: string | null
          processed_by: string
          status?: string
          total_records: number
          total_value: number
          unmatched_count?: number
        }
        Update: {
          auto_confirmed_count?: number
          bank_file_name?: string
          bank_file_type?: string
          company_id?: string
          created_at?: string
          divergent_count?: number
          id?: string
          matched_count?: number
          processed_at?: string | null
          processed_by?: string
          status?: string
          total_records?: number
          total_value?: number
          unmatched_count?: number
        }
        Relationships: []
      }
      bank_reconciliation_items: {
        Row: {
          bank_paid_date: string
          bank_paid_value: number
          bank_raw_data: Json
          bank_reference: string
          batch_id: string
          boleto_id: string | null
          created_at: string
          id: string
          match_status: string
          resolution: string | null
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          system_expected_value: number | null
          value_difference: number | null
        }
        Insert: {
          bank_paid_date: string
          bank_paid_value: number
          bank_raw_data: Json
          bank_reference: string
          batch_id: string
          boleto_id?: string | null
          created_at?: string
          id?: string
          match_status: string
          resolution?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          system_expected_value?: number | null
          value_difference?: number | null
        }
        Update: {
          bank_paid_date?: string
          bank_paid_value?: number
          bank_raw_data?: Json
          bank_reference?: string
          batch_id?: string
          boleto_id?: string | null
          created_at?: string
          id?: string
          match_status?: string
          resolution?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          system_expected_value?: number | null
          value_difference?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_reconciliation_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "bank_reconciliation_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      boleto_alert_config: {
        Row: {
          alert_1d_after_overdue: boolean | null
          alert_1d_before_due: boolean | null
          alert_3d_after_overdue: boolean | null
          alert_3d_before_due: boolean | null
          alert_7d_after_overdue: boolean | null
          alert_channel:
            | Database["public"]["Enums"]["boleto_alert_channel"]
            | null
          alert_on_due_day: boolean | null
          collection_reentry_after_days: number | null
          id: string
          tenant_id: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          alert_1d_after_overdue?: boolean | null
          alert_1d_before_due?: boolean | null
          alert_3d_after_overdue?: boolean | null
          alert_3d_before_due?: boolean | null
          alert_7d_after_overdue?: boolean | null
          alert_channel?:
            | Database["public"]["Enums"]["boleto_alert_channel"]
            | null
          alert_on_due_day?: boolean | null
          collection_reentry_after_days?: number | null
          id?: string
          tenant_id: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          alert_1d_after_overdue?: boolean | null
          alert_1d_before_due?: boolean | null
          alert_3d_after_overdue?: boolean | null
          alert_3d_before_due?: boolean | null
          alert_7d_after_overdue?: boolean | null
          alert_channel?:
            | Database["public"]["Enums"]["boleto_alert_channel"]
            | null
          alert_on_due_day?: boolean | null
          collection_reentry_after_days?: number | null
          id?: string
          tenant_id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "boleto_alert_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      boleto_events: {
        Row: {
          boleto_id: string
          created_at: string
          description: string
          event_type: Database["public"]["Enums"]["boleto_event_type"]
          id: string
          metadata: Json | null
          new_status: string | null
          performed_by: string | null
          performer_type:
            | Database["public"]["Enums"]["boleto_performer_type"]
            | null
          previous_status: string | null
          tenant_id: string
        }
        Insert: {
          boleto_id: string
          created_at?: string
          description: string
          event_type: Database["public"]["Enums"]["boleto_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?:
            | Database["public"]["Enums"]["boleto_performer_type"]
            | null
          previous_status?: string | null
          tenant_id: string
        }
        Update: {
          boleto_id?: string
          created_at?: string
          description?: string
          event_type?: Database["public"]["Enums"]["boleto_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?:
            | Database["public"]["Enums"]["boleto_performer_type"]
            | null
          previous_status?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boleto_events_boleto_id_fkey"
            columns: ["boleto_id"]
            isOneToOne: false
            referencedRelation: "boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boleto_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      boletos: {
        Row: {
          agreement_id: string | null
          alert_sent_1d: boolean | null
          alert_sent_3d: boolean | null
          alert_sent_due_day: boolean | null
          alert_sent_overdue_1d: boolean | null
          alert_sent_overdue_3d: boolean | null
          alert_sent_overdue_7d: boolean | null
          bank_code: string | null
          bank_reference: string | null
          barcode: string | null
          boleto_number: string
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          case_id: string
          collection_reentry_at: string | null
          collection_reentry_triggered: boolean | null
          context_type: Database["public"]["Enums"]["boleto_context_type"]
          created_at: string
          debt_id: string | null
          debtor_id: string
          digitable_line: string | null
          discount_value: number | null
          due_date: string
          fine_value: number | null
          id: string
          installment_id: string | null
          integration_error: string | null
          integration_payload: Json | null
          integration_response: Json | null
          integration_status:
            | Database["public"]["Enums"]["boleto_integration_status"]
            | null
          interest_value: number | null
          issue_date: string | null
          issued_by: string
          original_value: number
          overdue_days: number | null
          overdue_since: string | null
          paid_at: string | null
          paid_channel:
            | Database["public"]["Enums"]["boleto_paid_channel"]
            | null
          paid_value: number | null
          payment_proof_path: string | null
          pdf_path: string | null
          pix_key: string | null
          promise_id: string | null
          proposal_id: string | null
          replaced_by: string | null
          replaces: string | null
          sent_at: string | null
          sent_by: string | null
          sent_via: string | null
          status: Database["public"]["Enums"]["boleto_v2_status"]
          tenant_id: string
          updated_at: string
          value: number
          viewed_at: string | null
        }
        Insert: {
          agreement_id?: string | null
          alert_sent_1d?: boolean | null
          alert_sent_3d?: boolean | null
          alert_sent_due_day?: boolean | null
          alert_sent_overdue_1d?: boolean | null
          alert_sent_overdue_3d?: boolean | null
          alert_sent_overdue_7d?: boolean | null
          bank_code?: string | null
          bank_reference?: string | null
          barcode?: string | null
          boleto_number: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id: string
          collection_reentry_at?: string | null
          collection_reentry_triggered?: boolean | null
          context_type: Database["public"]["Enums"]["boleto_context_type"]
          created_at?: string
          debt_id?: string | null
          debtor_id: string
          digitable_line?: string | null
          discount_value?: number | null
          due_date: string
          fine_value?: number | null
          id?: string
          installment_id?: string | null
          integration_error?: string | null
          integration_payload?: Json | null
          integration_response?: Json | null
          integration_status?:
            | Database["public"]["Enums"]["boleto_integration_status"]
            | null
          interest_value?: number | null
          issue_date?: string | null
          issued_by: string
          original_value: number
          overdue_days?: number | null
          overdue_since?: string | null
          paid_at?: string | null
          paid_channel?:
            | Database["public"]["Enums"]["boleto_paid_channel"]
            | null
          paid_value?: number | null
          payment_proof_path?: string | null
          pdf_path?: string | null
          pix_key?: string | null
          promise_id?: string | null
          proposal_id?: string | null
          replaced_by?: string | null
          replaces?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: string | null
          status?: Database["public"]["Enums"]["boleto_v2_status"]
          tenant_id: string
          updated_at?: string
          value: number
          viewed_at?: string | null
        }
        Update: {
          agreement_id?: string | null
          alert_sent_1d?: boolean | null
          alert_sent_3d?: boolean | null
          alert_sent_due_day?: boolean | null
          alert_sent_overdue_1d?: boolean | null
          alert_sent_overdue_3d?: boolean | null
          alert_sent_overdue_7d?: boolean | null
          bank_code?: string | null
          bank_reference?: string | null
          barcode?: string | null
          boleto_number?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id?: string
          collection_reentry_at?: string | null
          collection_reentry_triggered?: boolean | null
          context_type?: Database["public"]["Enums"]["boleto_context_type"]
          created_at?: string
          debt_id?: string | null
          debtor_id?: string
          digitable_line?: string | null
          discount_value?: number | null
          due_date?: string
          fine_value?: number | null
          id?: string
          installment_id?: string | null
          integration_error?: string | null
          integration_payload?: Json | null
          integration_response?: Json | null
          integration_status?:
            | Database["public"]["Enums"]["boleto_integration_status"]
            | null
          interest_value?: number | null
          issue_date?: string | null
          issued_by?: string
          original_value?: number
          overdue_days?: number | null
          overdue_since?: string | null
          paid_at?: string | null
          paid_channel?:
            | Database["public"]["Enums"]["boleto_paid_channel"]
            | null
          paid_value?: number | null
          payment_proof_path?: string | null
          pdf_path?: string | null
          pix_key?: string | null
          promise_id?: string | null
          proposal_id?: string | null
          replaced_by?: string | null
          replaces?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: string | null
          status?: Database["public"]["Enums"]["boleto_v2_status"]
          tenant_id?: string
          updated_at?: string
          value?: number
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "boletos_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boletos_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boletos_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boletos_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boletos_replaces_fkey"
            columns: ["replaces"]
            isOneToOne: false
            referencedRelation: "boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boletos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_agreements: {
        Row: {
          case_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          installment_value: number
          installments: number
          signed_at: string | null
          status: Database["public"]["Enums"]["agreement_status_type"] | null
          tenant_id: string
          total_value: number
        }
        Insert: {
          case_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          installment_value: number
          installments?: number
          signed_at?: string | null
          status?: Database["public"]["Enums"]["agreement_status_type"] | null
          tenant_id: string
          total_value: number
        }
        Update: {
          case_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          installment_value?: number
          installments?: number
          signed_at?: string | null
          status?: Database["public"]["Enums"]["agreement_status_type"] | null
          tenant_id?: string
          total_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "case_agreements_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_agreements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_alerts: {
        Row: {
          case_id: string
          created_at: string
          id: string
          is_resolved: boolean | null
          message: string
          resolved_at: string | null
          tenant_id: string
          type: string
        }
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          is_resolved?: boolean | null
          message: string
          resolved_at?: string | null
          tenant_id: string
          type: string
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          is_resolved?: boolean | null
          message?: string
          resolved_at?: string | null
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_alerts_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_alerts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_approvals: {
        Row: {
          case_id: string
          created_at: string
          id: string
          justification: string | null
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["approval_status"] | null
          tenant_id: string
          type: Database["public"]["Enums"]["case_approval_type"]
        }
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          justification?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["approval_status"] | null
          tenant_id: string
          type: Database["public"]["Enums"]["case_approval_type"]
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          justification?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["approval_status"] | null
          tenant_id?: string
          type?: Database["public"]["Enums"]["case_approval_type"]
        }
        Relationships: [
          {
            foreignKeyName: "case_approvals_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_approvals_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_boletos: {
        Row: {
          barcode: string | null
          case_id: string
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          paid_at: string | null
          status: Database["public"]["Enums"]["boleto_status"] | null
          tenant_id: string
          url: string | null
          value: number
        }
        Insert: {
          barcode?: string | null
          case_id: string
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          paid_at?: string | null
          status?: Database["public"]["Enums"]["boleto_status"] | null
          tenant_id: string
          url?: string | null
          value: number
        }
        Update: {
          barcode?: string | null
          case_id?: string
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          paid_at?: string | null
          status?: Database["public"]["Enums"]["boleto_status"] | null
          tenant_id?: string
          url?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "case_boletos_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_boletos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_charges: {
        Row: {
          agreement_id: string | null
          amount: number
          cancelled_at: string | null
          case_id: string
          charge_type: string
          created_at: string
          debtor_id: string
          description: string
          due_date: string
          id: string
          installment_group_id: string | null
          installment_number: number | null
          invoice_url: string | null
          metadata: Json
          paid_at: string | null
          pix_payload: string | null
          pix_qr_code: string | null
          provider: string | null
          provider_charge_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          agreement_id?: string | null
          amount: number
          cancelled_at?: string | null
          case_id: string
          charge_type: string
          created_at?: string
          debtor_id: string
          description?: string
          due_date: string
          id?: string
          installment_group_id?: string | null
          installment_number?: number | null
          invoice_url?: string | null
          metadata?: Json
          paid_at?: string | null
          pix_payload?: string | null
          pix_qr_code?: string | null
          provider?: string | null
          provider_charge_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          agreement_id?: string | null
          amount?: number
          cancelled_at?: string | null
          case_id?: string
          charge_type?: string
          created_at?: string
          debtor_id?: string
          description?: string
          due_date?: string
          id?: string
          installment_group_id?: string | null
          installment_number?: number | null
          invoice_url?: string | null
          metadata?: Json
          paid_at?: string | null
          pix_qr_code?: string | null
          pix_payload?: string | null
          provider?: string | null
          provider_charge_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_charges_agreement_id_fkey"
            columns: ["agreement_id"]
            isOneToOne: false
            referencedRelation: "signed_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_charges_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_charges_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_charges_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_contacts: {
        Row: {
          case_id: string
          channel: Database["public"]["Enums"]["channel_type"]
          contacted_at: string
          created_at: string
          created_by: string | null
          duration_seconds: number | null
          id: string
          next_followup_at: string | null
          out_of_window: boolean | null
          out_of_window_justification: string | null
          result: Database["public"]["Enums"]["contact_result_type"]
          summary: string | null
          tenant_id: string
        }
        Insert: {
          case_id: string
          channel: Database["public"]["Enums"]["channel_type"]
          contacted_at?: string
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          id?: string
          next_followup_at?: string | null
          out_of_window?: boolean | null
          out_of_window_justification?: string | null
          result?: Database["public"]["Enums"]["contact_result_type"]
          summary?: string | null
          tenant_id: string
        }
        Update: {
          case_id?: string
          channel?: Database["public"]["Enums"]["channel_type"]
          contacted_at?: string
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          id?: string
          next_followup_at?: string | null
          out_of_window?: boolean | null
          out_of_window_justification?: string | null
          result?: Database["public"]["Enums"]["contact_result_type"]
          summary?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_contacts_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_contacts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_documents: {
        Row: {
          case_id: string
          created_at: string
          description: string | null
          file_path: string | null
          id: string
          name: string
          tenant_id: string
          type: Database["public"]["Enums"]["case_document_type"] | null
          uploaded_by: string | null
        }
        Insert: {
          case_id: string
          created_at?: string
          description?: string | null
          file_path?: string | null
          id?: string
          name: string
          tenant_id: string
          type?: Database["public"]["Enums"]["case_document_type"] | null
          uploaded_by?: string | null
        }
        Update: {
          case_id?: string
          created_at?: string
          description?: string | null
          file_path?: string | null
          id?: string
          name?: string
          tenant_id?: string
          type?: Database["public"]["Enums"]["case_document_type"] | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_documents_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_execution_counters: {
        Row: {
          case_id: string
          daily_email_count: number | null
          daily_sms_count: number | null
          daily_whatsapp_count: number | null
          day_reset_at: string | null
          id: string
          last_contact_at: string | null
          rule_id: string
          tenant_id: string
          total_executions: number | null
          updated_at: string
          week_reset_at: string | null
          weekly_contact_count: number | null
        }
        Insert: {
          case_id: string
          daily_email_count?: number | null
          daily_sms_count?: number | null
          daily_whatsapp_count?: number | null
          day_reset_at?: string | null
          id?: string
          last_contact_at?: string | null
          rule_id: string
          tenant_id: string
          total_executions?: number | null
          updated_at?: string
          week_reset_at?: string | null
          weekly_contact_count?: number | null
        }
        Update: {
          case_id?: string
          daily_email_count?: number | null
          daily_sms_count?: number | null
          daily_whatsapp_count?: number | null
          day_reset_at?: string | null
          id?: string
          last_contact_at?: string | null
          rule_id?: string
          tenant_id?: string
          total_executions?: number | null
          updated_at?: string
          week_reset_at?: string | null
          weekly_contact_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "case_execution_counters_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_execution_counters_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_execution_counters_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_installments: {
        Row: {
          agreement_id: string
          created_at: string
          due_date: string
          id: string
          number: number
          paid_at: string | null
          status: Database["public"]["Enums"]["installment_status"] | null
          tenant_id: string
          value: number
        }
        Insert: {
          agreement_id: string
          created_at?: string
          due_date: string
          id?: string
          number: number
          paid_at?: string | null
          status?: Database["public"]["Enums"]["installment_status"] | null
          tenant_id: string
          value: number
        }
        Update: {
          agreement_id?: string
          created_at?: string
          due_date?: string
          id?: string
          number?: number
          paid_at?: string | null
          status?: Database["public"]["Enums"]["installment_status"] | null
          tenant_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "case_installments_agreement_id_fkey"
            columns: ["agreement_id"]
            isOneToOne: false
            referencedRelation: "case_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_installments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_interactions: {
        Row: {
          approval_id: string | null
          boleto_id: string | null
          case_id: string
          channel: Database["public"]["Enums"]["interaction_channel"]
          content: string | null
          content_type: Database["public"]["Enums"]["content_type"]
          created_at: string
          created_by: string | null
          delivery_status: Database["public"]["Enums"]["delivery_status"]
          document_id: string | null
          emitter_id: string | null
          emitter_name: string | null
          emitter_type: Database["public"]["Enums"]["emitter_type"]
          id: string
          interaction_classification: Database["public"]["Enums"]["interaction_classification"]
          markers: string[] | null
          metadata: Json | null
          negotiation_id: string | null
          occurred_at: string
          operational_sentiment:
            | Database["public"]["Enums"]["operational_sentiment"]
            | null
          read_at: string | null
          read_status: Database["public"]["Enums"]["read_status"]
          requires_urgent_response: boolean | null
          response_deadline: string | null
          suggested_next_action: string | null
          tenant_id: string
          urgency_detected_by: string | null
          urgency_reason: string | null
        }
        Insert: {
          approval_id?: string | null
          boleto_id?: string | null
          case_id: string
          channel: Database["public"]["Enums"]["interaction_channel"]
          content?: string | null
          content_type?: Database["public"]["Enums"]["content_type"]
          created_at?: string
          created_by?: string | null
          delivery_status?: Database["public"]["Enums"]["delivery_status"]
          document_id?: string | null
          emitter_id?: string | null
          emitter_name?: string | null
          emitter_type?: Database["public"]["Enums"]["emitter_type"]
          id?: string
          interaction_classification?: Database["public"]["Enums"]["interaction_classification"]
          markers?: string[] | null
          metadata?: Json | null
          negotiation_id?: string | null
          occurred_at?: string
          operational_sentiment?:
            | Database["public"]["Enums"]["operational_sentiment"]
            | null
          read_at?: string | null
          read_status?: Database["public"]["Enums"]["read_status"]
          requires_urgent_response?: boolean | null
          response_deadline?: string | null
          suggested_next_action?: string | null
          tenant_id: string
          urgency_detected_by?: string | null
          urgency_reason?: string | null
        }
        Update: {
          approval_id?: string | null
          boleto_id?: string | null
          case_id?: string
          channel?: Database["public"]["Enums"]["interaction_channel"]
          content?: string | null
          content_type?: Database["public"]["Enums"]["content_type"]
          created_at?: string
          created_by?: string | null
          delivery_status?: Database["public"]["Enums"]["delivery_status"]
          document_id?: string | null
          emitter_id?: string | null
          emitter_name?: string | null
          emitter_type?: Database["public"]["Enums"]["emitter_type"]
          id?: string
          interaction_classification?: Database["public"]["Enums"]["interaction_classification"]
          markers?: string[] | null
          metadata?: Json | null
          negotiation_id?: string | null
          occurred_at?: string
          operational_sentiment?:
            | Database["public"]["Enums"]["operational_sentiment"]
            | null
          read_at?: string | null
          read_status?: Database["public"]["Enums"]["read_status"]
          requires_urgent_response?: boolean | null
          response_deadline?: string | null
          suggested_next_action?: string | null
          tenant_id?: string
          urgency_detected_by?: string | null
          urgency_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_interactions_approval_id_fkey"
            columns: ["approval_id"]
            isOneToOne: false
            referencedRelation: "case_approvals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_interactions_boleto_id_fkey"
            columns: ["boleto_id"]
            isOneToOne: false
            referencedRelation: "case_boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_interactions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_interactions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "case_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_interactions_negotiation_id_fkey"
            columns: ["negotiation_id"]
            isOneToOne: false
            referencedRelation: "case_negotiations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_interactions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_negotiations: {
        Row: {
          case_id: string
          created_at: string
          created_by: string | null
          discount_percent: number | null
          id: string
          installments: number | null
          notes: string | null
          proposed_value: number
          status: Database["public"]["Enums"]["proposal_status"] | null
          tenant_id: string
          valid_until: string | null
        }
        Insert: {
          case_id: string
          created_at?: string
          created_by?: string | null
          discount_percent?: number | null
          id?: string
          installments?: number | null
          notes?: string | null
          proposed_value: number
          status?: Database["public"]["Enums"]["proposal_status"] | null
          tenant_id: string
          valid_until?: string | null
        }
        Update: {
          case_id?: string
          created_at?: string
          created_by?: string | null
          discount_percent?: number | null
          id?: string
          installments?: number | null
          notes?: string | null
          proposed_value?: number
          status?: Database["public"]["Enums"]["proposal_status"] | null
          tenant_id?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_negotiations_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_negotiations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_notes: {
        Row: {
          case_id: string
          content: string
          created_at: string
          created_by: string | null
          id: string
          tenant_id: string
        }
        Insert: {
          case_id: string
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id: string
        }
        Update: {
          case_id?: string
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_notes_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_promises: {
        Row: {
          alert_sent_24h: boolean | null
          alert_sent_48h: boolean | null
          alert_sent_on_day: boolean | null
          broken_at: string | null
          broken_reason: string | null
          case_id: string
          created_at: string
          created_by: string | null
          google_calendar_event_id: string | null
          id: string
          promised_date: string
          promised_value: number
          reminder_sent: boolean | null
          reminder_sent_at: string | null
          status: Database["public"]["Enums"]["promise_status"] | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          alert_sent_24h?: boolean | null
          alert_sent_48h?: boolean | null
          alert_sent_on_day?: boolean | null
          broken_at?: string | null
          broken_reason?: string | null
          case_id: string
          created_at?: string
          created_by?: string | null
          google_calendar_event_id?: string | null
          id?: string
          promised_date: string
          promised_value: number
          reminder_sent?: boolean | null
          reminder_sent_at?: string | null
          status?: Database["public"]["Enums"]["promise_status"] | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          alert_sent_24h?: boolean | null
          alert_sent_48h?: boolean | null
          alert_sent_on_day?: boolean | null
          broken_at?: string | null
          broken_reason?: string | null
          case_id?: string
          created_at?: string
          created_by?: string | null
          google_calendar_event_id?: string | null
          id?: string
          promised_date?: string
          promised_value?: number
          reminder_sent?: boolean | null
          reminder_sent_at?: string | null
          status?: Database["public"]["Enums"]["promise_status"] | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_promises_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_promises_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_score_history: {
        Row: {
          calculated_at: string
          case_id: string
          components_snapshot: Json
          id: string
          score: number
          tenant_id: string
          trigger_event: string
        }
        Insert: {
          calculated_at?: string
          case_id: string
          components_snapshot?: Json
          id?: string
          score: number
          tenant_id: string
          trigger_event: string
        }
        Update: {
          calculated_at?: string
          case_id?: string
          components_snapshot?: Json
          id?: string
          score?: number
          tenant_id?: string
          trigger_event?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_score_history_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_score_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_stage_history: {
        Row: {
          case_id: string
          changed_by: string | null
          created_at: string
          from_stage: string | null
          id: string
          notes: string | null
          tenant_id: string
          to_stage: string
        }
        Insert: {
          case_id: string
          changed_by?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          notes?: string | null
          tenant_id: string
          to_stage: string
        }
        Update: {
          case_id?: string
          changed_by?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          notes?: string | null
          tenant_id?: string
          to_stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_stage_history_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_stage_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_tasks: {
        Row: {
          assigned_to: string | null
          case_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          created_by_type: string | null
          description: string | null
          due_at: string | null
          id: string
          source_entity_id: string | null
          source_entity_type: string | null
          status: Database["public"]["Enums"]["case_task_status"] | null
          task_type: string | null
          tenant_id: string
          title: string
        }
        Insert: {
          assigned_to?: string | null
          case_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_type?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          source_entity_id?: string | null
          source_entity_type?: string | null
          status?: Database["public"]["Enums"]["case_task_status"] | null
          task_type?: string | null
          tenant_id: string
          title: string
        }
        Update: {
          assigned_to?: string | null
          case_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_type?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          source_entity_id?: string | null
          source_entity_type?: string | null
          status?: Database["public"]["Enums"]["case_task_status"] | null
          task_type?: string | null
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_tasks_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_tasks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portfolios: {
        Row: {
          carencia_dias: number
          city: string | null
          cnpj: string | null
          created_at: string
          id: string
          juros_diario: number
          name: string
          state: string | null
          status: string
          store_name: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          carencia_dias?: number
          city?: string | null
          cnpj?: string | null
          created_at?: string
          id?: string
          juros_diario?: number
          name: string
          state?: string | null
          status?: string
          store_name?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          carencia_dias?: number
          city?: string | null
          cnpj?: string | null
          created_at?: string
          id?: string
          juros_diario?: number
          name?: string
          state?: string | null
          status?: string
          store_name?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      collection_cases: {
        Row: {
          assigned_to: string | null
          assigned_type: Database["public"]["Enums"]["agent_type"] | null
          contact_score: number | null
          contact_status: string | null
          created_at: string
          created_by: string | null
          debtor_id: string
          debts_count: number | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          last_contact_at: string | null
          last_stage_change_at: string | null
          negotiation_status: string | null
          next_action: string | null
          next_action_date: string | null
          overdue_days: number | null
          portfolio_id: string | null
          priority: string | null
          recovery_score: number | null
          stage: Database["public"]["Enums"]["case_stage"] | null
          tags: string[] | null
          tenant_id: string
          total_current_balance: number | null
          total_debt: number | null
          total_original_value: number | null
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          assigned_type?: Database["public"]["Enums"]["agent_type"] | null
          contact_score?: number | null
          contact_status?: string | null
          created_at?: string
          created_by?: string | null
          debtor_id: string
          debts_count?: number | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          last_contact_at?: string | null
          last_stage_change_at?: string | null
          negotiation_status?: string | null
          next_action?: string | null
          next_action_date?: string | null
          overdue_days?: number | null
          portfolio_id?: string | null
          priority?: string | null
          recovery_score?: number | null
          stage?: Database["public"]["Enums"]["case_stage"] | null
          tags?: string[] | null
          tenant_id: string
          total_current_balance?: number | null
          total_debt?: number | null
          total_original_value?: number | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          assigned_type?: Database["public"]["Enums"]["agent_type"] | null
          contact_score?: number | null
          contact_status?: string | null
          created_at?: string
          created_by?: string | null
          debtor_id?: string
          debts_count?: number | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          last_contact_at?: string | null
          last_stage_change_at?: string | null
          negotiation_status?: string | null
          next_action?: string | null
          next_action_date?: string | null
          overdue_days?: number | null
          portfolio_id?: string | null
          priority?: string | null
          recovery_score?: number | null
          stage?: Database["public"]["Enums"]["case_stage"] | null
          tags?: string[] | null
          tenant_id?: string
          total_current_balance?: number | null
          total_debt?: number | null
          total_original_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_cases_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_cases_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_cases_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_policy: {
        Row: {
          allowed_weekdays: number[] | null
          approval_deadline_hours: number | null
          block_on_active_agreement: boolean | null
          block_on_active_promise: boolean | null
          block_on_contestation: boolean | null
          block_on_hostility: boolean | null
          created_at: string
          escalate_after_broken_promises: number | null
          escalate_after_no_response: number | null
          execution_window_end: string | null
          execution_window_start: string | null
          human_contact_allowed_weekdays: number[] | null
          human_contact_window_end: string | null
          human_contact_window_start: string | null
          id: string
          max_email_per_day: number | null
          max_sms_per_day: number | null
          max_weekly_attempts: number | null
          max_whatsapp_per_day: number | null
          min_channel_interval_hours: number | null
          out_of_window_action: string | null
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allowed_weekdays?: number[] | null
          approval_deadline_hours?: number | null
          block_on_active_agreement?: boolean | null
          block_on_active_promise?: boolean | null
          block_on_contestation?: boolean | null
          block_on_hostility?: boolean | null
          created_at?: string
          escalate_after_broken_promises?: number | null
          escalate_after_no_response?: number | null
          execution_window_end?: string | null
          execution_window_start?: string | null
          human_contact_allowed_weekdays?: number[] | null
          human_contact_window_end?: string | null
          human_contact_window_start?: string | null
          id?: string
          max_email_per_day?: number | null
          max_sms_per_day?: number | null
          max_weekly_attempts?: number | null
          max_whatsapp_per_day?: number | null
          min_channel_interval_hours?: number | null
          out_of_window_action?: string | null
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_weekdays?: number[] | null
          approval_deadline_hours?: number | null
          block_on_active_agreement?: boolean | null
          block_on_active_promise?: boolean | null
          block_on_contestation?: boolean | null
          block_on_hostility?: boolean | null
          created_at?: string
          escalate_after_broken_promises?: number | null
          escalate_after_no_response?: number | null
          execution_window_end?: string | null
          execution_window_start?: string | null
          human_contact_allowed_weekdays?: number[] | null
          human_contact_window_end?: string | null
          human_contact_window_start?: string | null
          id?: string
          max_email_per_day?: number | null
          max_sms_per_day?: number | null
          max_weekly_attempts?: number | null
          max_whatsapp_per_day?: number | null
          min_channel_interval_hours?: number | null
          out_of_window_action?: string | null
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collection_policy_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_queue: {
        Row: {
          assigned_to: string | null
          case_id: string
          created_at: string
          current_step: number | null
          debt_id: string | null
          debtor_id: string
          id: string
          next_action_at: string | null
          rule_id: string | null
          status: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          case_id: string
          created_at?: string
          current_step?: number | null
          debt_id?: string | null
          debtor_id: string
          id?: string
          next_action_at?: string | null
          rule_id?: string | null
          status?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          case_id?: string
          created_at?: string
          current_step?: number | null
          debt_id?: string | null
          debtor_id?: string
          id?: string
          next_action_at?: string | null
          rule_id?: string | null
          status?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_queue_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_queue_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_queue_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_queue_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_queue_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_rule_steps: {
        Row: {
          channel: Database["public"]["Enums"]["rule_step_channel"]
          created_at: string
          eligibility_conditions: Json | null
          escalate_to_stage: string | null
          execution_window_end: string | null
          execution_window_start: string | null
          fallback_task_description: string | null
          fallback_to_human: boolean | null
          id: string
          on_no_response_action:
            | Database["public"]["Enums"]["no_response_action"]
            | null
          on_promise_action:
            | Database["public"]["Enums"]["promise_action"]
            | null
          on_response_action:
            | Database["public"]["Enums"]["response_action"]
            | null
          requires_step_approval: boolean | null
          rule_id: string
          skip_if_conditions: Json | null
          skip_weekends: boolean | null
          step_name: string | null
          step_order: number
          template_id: string | null
          tenant_id: string
          tone_level: number
          wait_days_after_previous: number | null
          wait_hours_after_previous: number | null
        }
        Insert: {
          channel?: Database["public"]["Enums"]["rule_step_channel"]
          created_at?: string
          eligibility_conditions?: Json | null
          escalate_to_stage?: string | null
          execution_window_end?: string | null
          execution_window_start?: string | null
          fallback_task_description?: string | null
          fallback_to_human?: boolean | null
          id?: string
          on_no_response_action?:
            | Database["public"]["Enums"]["no_response_action"]
            | null
          on_promise_action?:
            | Database["public"]["Enums"]["promise_action"]
            | null
          on_response_action?:
            | Database["public"]["Enums"]["response_action"]
            | null
          requires_step_approval?: boolean | null
          rule_id: string
          skip_if_conditions?: Json | null
          skip_weekends?: boolean | null
          step_name?: string | null
          step_order: number
          template_id?: string | null
          tenant_id: string
          tone_level?: number
          wait_days_after_previous?: number | null
          wait_hours_after_previous?: number | null
        }
        Update: {
          channel?: Database["public"]["Enums"]["rule_step_channel"]
          created_at?: string
          eligibility_conditions?: Json | null
          escalate_to_stage?: string | null
          execution_window_end?: string | null
          execution_window_start?: string | null
          fallback_task_description?: string | null
          fallback_to_human?: boolean | null
          id?: string
          on_no_response_action?:
            | Database["public"]["Enums"]["no_response_action"]
            | null
          on_promise_action?:
            | Database["public"]["Enums"]["promise_action"]
            | null
          on_response_action?:
            | Database["public"]["Enums"]["response_action"]
            | null
          requires_step_approval?: boolean | null
          rule_id?: string
          skip_if_conditions?: Json | null
          skip_weekends?: boolean | null
          step_name?: string | null
          step_order?: number
          template_id?: string | null
          tenant_id?: string
          tone_level?: number
          wait_days_after_previous?: number | null
          wait_hours_after_previous?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "collection_rule_steps_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_rule_steps_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_rule_steps_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_rules: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string | null
          description: string | null
          global_conditions: Json | null
          id: string
          is_active: boolean | null
          max_executions_per_case: number | null
          name: string
          portfolio_id: string | null
          priority_rules: Json | null
          reentry_allowed: boolean | null
          reentry_wait_days: number | null
          requires_approval: boolean | null
          rule_status:
            | Database["public"]["Enums"]["collection_rule_status"]
            | null
          steps: Json
          tenant_id: string
          updated_at: string
          wallet_scope: string[] | null
        }
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          global_conditions?: Json | null
          id?: string
          is_active?: boolean | null
          max_executions_per_case?: number | null
          name: string
          portfolio_id?: string | null
          priority_rules?: Json | null
          reentry_allowed?: boolean | null
          reentry_wait_days?: number | null
          requires_approval?: boolean | null
          rule_status?:
            | Database["public"]["Enums"]["collection_rule_status"]
            | null
          steps?: Json
          tenant_id: string
          updated_at?: string
          wallet_scope?: string[] | null
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          global_conditions?: Json | null
          id?: string
          is_active?: boolean | null
          max_executions_per_case?: number | null
          name?: string
          portfolio_id?: string | null
          priority_rules?: Json | null
          reentry_allowed?: boolean | null
          reentry_wait_days?: number | null
          requires_approval?: boolean | null
          rule_status?:
            | Database["public"]["Enums"]["collection_rule_status"]
            | null
          steps?: Json
          tenant_id?: string
          updated_at?: string
          wallet_scope?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "collection_rules_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_calculations: {
        Row: {
          calculated_at: string
          case_id: string
          commission_percent: number
          commission_value: number
          config_id: string
          created_at: string
          creditor_repasse: number
          id: string
          payment_report_id: string | null
          recovered_event_id: string
          recovered_event_type: string
          recovered_value: number
          status: string
          wallet_id: string
        }
        Insert: {
          calculated_at: string
          case_id: string
          commission_percent: number
          commission_value: number
          config_id: string
          created_at?: string
          creditor_repasse: number
          id?: string
          payment_report_id?: string | null
          recovered_event_id: string
          recovered_event_type: string
          recovered_value: number
          status?: string
          wallet_id: string
        }
        Update: {
          calculated_at?: string
          case_id?: string
          commission_percent?: number
          commission_value?: number
          config_id?: string
          created_at?: string
          creditor_repasse?: number
          id?: string
          payment_report_id?: string | null
          recovered_event_id?: string
          recovered_event_type?: string
          recovered_value?: number
          status?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_calculations_config_id_fkey"
            columns: ["config_id"]
            isOneToOne: false
            referencedRelation: "commission_configs"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_configs: {
        Row: {
          active: boolean
          base_commission_percent: number | null
          commission_basis: string
          commission_type: string
          company_id: string
          created_at: string
          created_by: string
          creditor_cnpj: string
          creditor_email: string
          creditor_name: string
          fixed_value_per_case: number | null
          id: string
          next_payment_date: string | null
          payment_frequency: string
          tiers: Json | null
          updated_at: string
          wallet_id: string
        }
        Insert: {
          active?: boolean
          base_commission_percent?: number | null
          commission_basis?: string
          commission_type: string
          company_id: string
          created_at?: string
          created_by: string
          creditor_cnpj: string
          creditor_email: string
          creditor_name: string
          fixed_value_per_case?: number | null
          id?: string
          next_payment_date?: string | null
          payment_frequency?: string
          tiers?: Json | null
          updated_at?: string
          wallet_id: string
        }
        Update: {
          active?: boolean
          base_commission_percent?: number | null
          commission_basis?: string
          commission_type?: string
          company_id?: string
          created_at?: string
          created_by?: string
          creditor_cnpj?: string
          creditor_email?: string
          creditor_name?: string
          fixed_value_per_case?: number | null
          id?: string
          next_payment_date?: string | null
          payment_frequency?: string
          tiers?: Json | null
          updated_at?: string
          wallet_id?: string
        }
        Relationships: []
      }
      commission_reports: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          cases_count: number
          created_at: string
          created_by: string
          id: string
          paid_at: string | null
          period_end: string
          period_start: string
          report_file_path: string | null
          status: string
          total_commission: number
          total_recovered: number
          total_repasse: number
          wallet_id: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          cases_count: number
          created_at?: string
          created_by: string
          id?: string
          paid_at?: string | null
          period_end: string
          period_start: string
          report_file_path?: string | null
          status?: string
          total_commission: number
          total_recovered: number
          total_repasse: number
          wallet_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          cases_count?: number
          created_at?: string
          created_by?: string
          id?: string
          paid_at?: string | null
          period_end?: string
          period_start?: string
          report_file_path?: string | null
          status?: string
          total_commission?: number
          total_recovered?: number
          total_repasse?: number
          wallet_id?: string
        }
        Relationships: []
      }
      communication_logs: {
        Row: {
          case_id: string | null
          channel: string
          created_at: string
          debtor_id: string | null
          error_message: string | null
          id: string
          message: string
          message_id: string | null
          phone: string | null
          sent_at: string
          sent_by: string | null
          status: string
          tenant_id: string | null
        }
        Insert: {
          case_id?: string | null
          channel?: string
          created_at?: string
          debtor_id?: string | null
          error_message?: string | null
          id?: string
          message: string
          message_id?: string | null
          phone?: string | null
          sent_at?: string
          sent_by?: string | null
          status?: string
          tenant_id?: string | null
        }
        Update: {
          case_id?: string | null
          channel?: string
          created_at?: string
          debtor_id?: string | null
          error_message?: string | null
          id?: string
          message?: string
          message_id?: string | null
          phone?: string | null
          sent_at?: string
          sent_by?: string | null
          status?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "communication_logs_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_logs_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      company_setup_status: {
        Row: {
          created_at: string
          id: string
          setup_completed_at: string | null
          setup_completed_by: string | null
          steps_completed: Json
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          setup_completed_at?: string | null
          setup_completed_by?: string | null
          steps_completed?: Json
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          setup_completed_at?: string | null
          setup_completed_by?: string | null
          steps_completed?: Json
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_setup_status_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      company_subscriptions: {
        Row: {
          company_id: string
          created_at: string
          current_period_end: string
          current_period_start: string
          external_subscription_id: string | null
          id: string
          plan_id: string
          status: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          external_subscription_id?: string | null
          id?: string
          plan_id: string
          status?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          external_subscription_id?: string | null
          id?: string
          plan_id?: string
          status?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "saas_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          agent_type: Database["public"]["Enums"]["agent_type"]
          agent_user_id: string | null
          ai_confidence: number | null
          ai_intent_detected: Database["public"]["Enums"]["ai_intent"] | null
          case_id: string
          channel: Database["public"]["Enums"]["channel_type"]
          content: string | null
          created_at: string
          debt_id: string | null
          debtor_id: string
          delivered_at: string | null
          direction: Database["public"]["Enums"]["contact_direction"]
          escalated: boolean | null
          escalated_reason: string | null
          escalated_to: string | null
          id: string
          media_url: string | null
          read_at: string | null
          responded_at: string | null
          sent_at: string | null
          tenant_id: string
        }
        Insert: {
          agent_type: Database["public"]["Enums"]["agent_type"]
          agent_user_id?: string | null
          ai_confidence?: number | null
          ai_intent_detected?: Database["public"]["Enums"]["ai_intent"] | null
          case_id: string
          channel: Database["public"]["Enums"]["channel_type"]
          content?: string | null
          created_at?: string
          debt_id?: string | null
          debtor_id: string
          delivered_at?: string | null
          direction: Database["public"]["Enums"]["contact_direction"]
          escalated?: boolean | null
          escalated_reason?: string | null
          escalated_to?: string | null
          id?: string
          media_url?: string | null
          read_at?: string | null
          responded_at?: string | null
          sent_at?: string | null
          tenant_id: string
        }
        Update: {
          agent_type?: Database["public"]["Enums"]["agent_type"]
          agent_user_id?: string | null
          ai_confidence?: number | null
          ai_intent_detected?: Database["public"]["Enums"]["ai_intent"] | null
          case_id?: string
          channel?: Database["public"]["Enums"]["channel_type"]
          content?: string | null
          created_at?: string
          debt_id?: string | null
          debtor_id?: string
          delivered_at?: string | null
          direction?: Database["public"]["Enums"]["contact_direction"]
          escalated?: boolean | null
          escalated_reason?: string | null
          escalated_to?: string | null
          id?: string
          media_url?: string | null
          read_at?: string | null
          responded_at?: string | null
          sent_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_errors: {
        Row: {
          autocorrigido: boolean | null
          caso_id: string | null
          created_at: string | null
          devedor_id: string | null
          devedor_nome: string | null
          fase_atual: number | null
          id: string
          mensagem_corrigida: string | null
          mensagem_original: string | null
          requer_humano: boolean | null
          session_id: string | null
          tenant_id: string
          tipo_erro: string
          visualizado: boolean | null
        }
        Insert: {
          autocorrigido?: boolean | null
          caso_id?: string | null
          created_at?: string | null
          devedor_id?: string | null
          devedor_nome?: string | null
          fase_atual?: number | null
          id?: string
          mensagem_corrigida?: string | null
          mensagem_original?: string | null
          requer_humano?: boolean | null
          session_id?: string | null
          tenant_id: string
          tipo_erro: string
          visualizado?: boolean | null
        }
        Update: {
          autocorrigido?: boolean | null
          caso_id?: string | null
          created_at?: string | null
          devedor_id?: string | null
          devedor_nome?: string | null
          fase_atual?: number | null
          id?: string
          mensagem_corrigida?: string | null
          mensagem_original?: string | null
          requer_humano?: boolean | null
          session_id?: string | null
          tenant_id?: string
          tipo_erro?: string
          visualizado?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_errors_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_sessions: {
        Row: {
          address_confirmed: boolean
          case_id: string | null
          created_at: string | null
          current_phase: number
          current_step: string
          debtor_id: string
          id: string
          identity_confirmed: boolean
          last_message_at: string | null
          locked: boolean
          locked_at: string | null
          phase5_substep: string | null
          presentation_done: boolean
          status: string
          tenant_id: string
          turn_count: number
          updated_at: string | null
        }
        Insert: {
          address_confirmed?: boolean
          case_id?: string | null
          created_at?: string | null
          current_phase?: number
          current_step?: string
          debtor_id: string
          id?: string
          identity_confirmed?: boolean
          last_message_at?: string | null
          locked?: boolean
          locked_at?: string | null
          phase5_substep?: string | null
          presentation_done?: boolean
          status?: string
          tenant_id: string
          turn_count?: number
          updated_at?: string | null
        }
        Update: {
          address_confirmed?: boolean
          case_id?: string | null
          created_at?: string | null
          current_phase?: number
          current_step?: string
          debtor_id?: string
          id?: string
          identity_confirmed?: boolean
          last_message_at?: string | null
          locked?: boolean
          locked_at?: string | null
          phase5_substep?: string | null
          presentation_done?: boolean
          status?: string
          tenant_id?: string
          turn_count?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_sessions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_sessions_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      counter_proposals: {
        Row: {
          analysis_notes: string | null
          analyzed_at: string | null
          analyzed_by: string | null
          created_at: string
          debtor_justification: string | null
          id: string
          modality: Database["public"]["Enums"]["payment_modality"]
          policy_check_snapshot: Json | null
          proposal_id: string
          registered_by: string | null
          requested_discount_percent: number | null
          requested_entry_value: number | null
          requested_first_date: string | null
          requested_installments: number | null
          requested_value: number
          status: Database["public"]["Enums"]["counter_proposal_status"]
          tenant_id: string
          trail_id: string
          within_policy: boolean | null
        }
        Insert: {
          analysis_notes?: string | null
          analyzed_at?: string | null
          analyzed_by?: string | null
          created_at?: string
          debtor_justification?: string | null
          id?: string
          modality?: Database["public"]["Enums"]["payment_modality"]
          policy_check_snapshot?: Json | null
          proposal_id: string
          registered_by?: string | null
          requested_discount_percent?: number | null
          requested_entry_value?: number | null
          requested_first_date?: string | null
          requested_installments?: number | null
          requested_value: number
          status?: Database["public"]["Enums"]["counter_proposal_status"]
          tenant_id: string
          trail_id: string
          within_policy?: boolean | null
        }
        Update: {
          analysis_notes?: string | null
          analyzed_at?: string | null
          analyzed_by?: string | null
          created_at?: string
          debtor_justification?: string | null
          id?: string
          modality?: Database["public"]["Enums"]["payment_modality"]
          policy_check_snapshot?: Json | null
          proposal_id?: string
          registered_by?: string | null
          requested_discount_percent?: number | null
          requested_entry_value?: number | null
          requested_first_date?: string | null
          requested_installments?: number | null
          requested_value?: number
          status?: Database["public"]["Enums"]["counter_proposal_status"]
          tenant_id?: string
          trail_id?: string
          within_policy?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "counter_proposals_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "counter_proposals_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "counter_proposals_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_job_health: {
        Row: {
          consecutive_failures: number
          expected_interval_minutes: number
          id: string
          job_name: string
          last_failure_at: string | null
          last_failure_error: string | null
          last_run_at: string | null
          last_success_at: string | null
          next_expected_run_at: string | null
          status: string
          total_failures: number
          total_runs: number
          updated_at: string
        }
        Insert: {
          consecutive_failures?: number
          expected_interval_minutes: number
          id?: string
          job_name: string
          last_failure_at?: string | null
          last_failure_error?: string | null
          last_run_at?: string | null
          last_success_at?: string | null
          next_expected_run_at?: string | null
          status?: string
          total_failures?: number
          total_runs?: number
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          expected_interval_minutes?: number
          id?: string
          job_name?: string
          last_failure_at?: string | null
          last_failure_error?: string | null
          last_run_at?: string | null
          last_success_at?: string | null
          next_expected_run_at?: string | null
          status?: string
          total_failures?: number
          total_runs?: number
          updated_at?: string
        }
        Relationships: []
      }
      dashboard_snapshots: {
        Row: {
          calculated_at: string
          created_at: string
          expires_at: string
          id: string
          metrics: Json
          period_key: string
          portfolio_id: string | null
          snapshot_type: string
          tenant_id: string
        }
        Insert: {
          calculated_at?: string
          created_at?: string
          expires_at?: string
          id?: string
          metrics?: Json
          period_key: string
          portfolio_id?: string | null
          snapshot_type: string
          tenant_id: string
        }
        Update: {
          calculated_at?: string
          created_at?: string
          expires_at?: string
          id?: string
          metrics?: Json
          period_key?: string
          portfolio_id?: string | null
          snapshot_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_snapshots_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboard_snapshots_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      debtor_channel_optouts: {
        Row: {
          active: boolean
          case_id: string | null
          channel: string
          company_id: string
          created_at: string
          debtor_id: string
          id: string
          opted_out_at: string
          opted_out_reason: string | null
          opted_out_via: string
          registered_by: string | null
          revocation_approval_id: string | null
          revocation_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
        }
        Insert: {
          active?: boolean
          case_id?: string | null
          channel: string
          company_id: string
          created_at?: string
          debtor_id: string
          id?: string
          opted_out_at?: string
          opted_out_reason?: string | null
          opted_out_via: string
          registered_by?: string | null
          revocation_approval_id?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Update: {
          active?: boolean
          case_id?: string | null
          channel?: string
          company_id?: string
          created_at?: string
          debtor_id?: string
          id?: string
          opted_out_at?: string
          opted_out_reason?: string | null
          opted_out_via?: string
          registered_by?: string | null
          revocation_approval_id?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Relationships: []
      }
      debtor_portal_sessions: {
        Row: {
          actions_taken: string[]
          created_at: string
          debtor_id: string
          expires_at: string
          id: string
          ip_address: string | null
          pages_accessed: string[]
          session_token: string
          user_agent: string | null
        }
        Insert: {
          actions_taken?: string[]
          created_at?: string
          debtor_id: string
          expires_at: string
          id?: string
          ip_address?: string | null
          pages_accessed?: string[]
          session_token: string
          user_agent?: string | null
        }
        Update: {
          actions_taken?: string[]
          created_at?: string
          debtor_id?: string
          expires_at?: string
          id?: string
          ip_address?: string | null
          pages_accessed?: string[]
          session_token?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      debtor_restrictions: {
        Row: {
          active: boolean
          company_id: string
          cpf_cnpj: string
          created_at: string
          created_by: string
          id: string
          legal_reference: string | null
          reason: string
          restriction_type: string
          source: string
          updated_at: string
          valid_from: string
          valid_until: string | null
          verified: boolean
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          active?: boolean
          company_id: string
          cpf_cnpj: string
          created_at?: string
          created_by: string
          id?: string
          legal_reference?: string | null
          reason: string
          restriction_type: string
          source: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          active?: boolean
          company_id?: string
          cpf_cnpj?: string
          created_at?: string
          created_by?: string
          id?: string
          legal_reference?: string | null
          reason?: string
          restriction_type?: string
          source?: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      debtors: {
        Row: {
          address_city: string | null
          address_state: string | null
          address_street: string | null
          address_zip: string | null
          contact_preference: Database["public"]["Enums"]["channel_type"] | null
          contact_score: number | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          document_number: string
          document_type: string
          email: string | null
          enrichment_last_attempt_at: string | null
          enrichment_status: string | null
          id: string
          lgpd_consent_basis: string | null
          lgpd_data_collected_at: string | null
          lgpd_data_source: string | null
          lgpd_deletion_processed: boolean | null
          lgpd_deletion_processed_at: string | null
          lgpd_deletion_requested: boolean | null
          lgpd_deletion_requested_at: string | null
          lgpd_opt_out: boolean | null
          name: string
          notes: string | null
          opt_out_at: string | null
          phone_primary: string | null
          phone_secondary: string | null
          tags: string[] | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          address_city?: string | null
          address_state?: string | null
          address_street?: string | null
          address_zip?: string | null
          contact_preference?:
            | Database["public"]["Enums"]["channel_type"]
            | null
          contact_score?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_number: string
          document_type: string
          email?: string | null
          enrichment_last_attempt_at?: string | null
          enrichment_status?: string | null
          id?: string
          lgpd_consent_basis?: string | null
          lgpd_data_collected_at?: string | null
          lgpd_data_source?: string | null
          lgpd_deletion_processed?: boolean | null
          lgpd_deletion_processed_at?: string | null
          lgpd_deletion_requested?: boolean | null
          lgpd_deletion_requested_at?: string | null
          lgpd_opt_out?: boolean | null
          name: string
          notes?: string | null
          opt_out_at?: string | null
          phone_primary?: string | null
          phone_secondary?: string | null
          tags?: string[] | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address_city?: string | null
          address_state?: string | null
          address_street?: string | null
          address_zip?: string | null
          contact_preference?:
            | Database["public"]["Enums"]["channel_type"]
            | null
          contact_score?: number | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_number?: string
          document_type?: string
          email?: string | null
          enrichment_last_attempt_at?: string | null
          enrichment_status?: string | null
          id?: string
          lgpd_consent_basis?: string | null
          lgpd_data_collected_at?: string | null
          lgpd_data_source?: string | null
          lgpd_deletion_processed?: boolean | null
          lgpd_deletion_processed_at?: string | null
          lgpd_deletion_requested?: boolean | null
          lgpd_deletion_requested_at?: string | null
          lgpd_opt_out?: boolean | null
          name?: string
          notes?: string | null
          opt_out_at?: string | null
          phone_primary?: string | null
          phone_secondary?: string | null
          tags?: string[] | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debtors_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      debts: {
        Row: {
          aging_bucket: Database["public"]["Enums"]["aging_bucket"] | null
          created_at: string
          creditor_document: string | null
          creditor_name: string | null
          days_overdue: number | null
          debtor_id: string
          deleted_at: string | null
          deleted_by: string | null
          due_date: string
          external_reference: string | null
          id: string
          interest_amount: number | null
          metadata: Json | null
          original_amount: number
          penalty_amount: number | null
          portfolio_id: string | null
          prescription_date: string | null
          status: Database["public"]["Enums"]["debt_status"] | null
          tenant_id: string
          total_amount: number
          updated_at: string
        }
        Insert: {
          aging_bucket?: Database["public"]["Enums"]["aging_bucket"] | null
          created_at?: string
          creditor_document?: string | null
          creditor_name?: string | null
          days_overdue?: number | null
          debtor_id: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date: string
          external_reference?: string | null
          id?: string
          interest_amount?: number | null
          metadata?: Json | null
          original_amount: number
          penalty_amount?: number | null
          portfolio_id?: string | null
          prescription_date?: string | null
          status?: Database["public"]["Enums"]["debt_status"] | null
          tenant_id: string
          total_amount: number
          updated_at?: string
        }
        Update: {
          aging_bucket?: Database["public"]["Enums"]["aging_bucket"] | null
          created_at?: string
          creditor_document?: string | null
          creditor_name?: string | null
          days_overdue?: number | null
          debtor_id?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string
          external_reference?: string | null
          id?: string
          interest_amount?: number | null
          metadata?: Json | null
          original_amount?: number
          penalty_amount?: number | null
          portfolio_id?: string | null
          prescription_date?: string | null
          status?: Database["public"]["Enums"]["debt_status"] | null
          tenant_id?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debts_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_proofs: {
        Row: {
          channel: string
          company_id: string
          content_hash: string
          created_at: string
          delivery_status: string
          delivery_timestamp: string
          document_id: string | null
          id: string
          interaction_id: string
          legal_validity: string
          proof_type: string
          provider_delivery_receipt: Json | null
          provider_message_id: string | null
          read_timestamp: string | null
          recipient_identifier: string
        }
        Insert: {
          channel: string
          company_id: string
          content_hash: string
          created_at?: string
          delivery_status: string
          delivery_timestamp: string
          document_id?: string | null
          id?: string
          interaction_id: string
          legal_validity: string
          proof_type: string
          provider_delivery_receipt?: Json | null
          provider_message_id?: string | null
          read_timestamp?: string | null
          recipient_identifier: string
        }
        Update: {
          channel?: string
          company_id?: string
          content_hash?: string
          created_at?: string
          delivery_status?: string
          delivery_timestamp?: string
          document_id?: string | null
          id?: string
          interaction_id?: string
          legal_validity?: string
          proof_type?: string
          provider_delivery_receipt?: Json | null
          provider_message_id?: string | null
          read_timestamp?: string | null
          recipient_identifier?: string
        }
        Relationships: []
      }
      disaster_recovery_log: {
        Row: {
          backup_path: string | null
          backup_size_mb: number | null
          backup_type: string
          created_at: string
          error_message: string | null
          id: string
          status: string
          verification_passed: boolean | null
          verification_tables_checked: string[] | null
        }
        Insert: {
          backup_path?: string | null
          backup_size_mb?: number | null
          backup_type: string
          created_at?: string
          error_message?: string | null
          id?: string
          status: string
          verification_passed?: boolean | null
          verification_tables_checked?: string[] | null
        }
        Update: {
          backup_path?: string | null
          backup_size_mb?: number | null
          backup_type?: string
          created_at?: string
          error_message?: string | null
          id?: string
          status?: string
          verification_passed?: boolean | null
          verification_tables_checked?: string[] | null
        }
        Relationships: []
      }
      document_events: {
        Row: {
          created_at: string
          description: string | null
          document_id: string
          event_type: Database["public"]["Enums"]["doc_event_type"]
          id: string
          metadata: Json | null
          performed_by: string | null
          performer_type: Database["public"]["Enums"]["doc_performer_type"]
          tenant_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          document_id: string
          event_type: Database["public"]["Enums"]["doc_event_type"]
          id?: string
          metadata?: Json | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["doc_performer_type"]
          tenant_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          document_id?: string
          event_type?: Database["public"]["Enums"]["doc_event_type"]
          id?: string
          metadata?: Json | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["doc_performer_type"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_events_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "generated_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      document_template_versions: {
        Row: {
          change_summary: string | null
          content_html: string
          created_at: string
          created_by: string | null
          footer_html: string | null
          header_html: string | null
          id: string
          template_id: string
          tenant_id: string
          variables_used: string[] | null
          version_number: number
        }
        Insert: {
          change_summary?: string | null
          content_html?: string
          created_at?: string
          created_by?: string | null
          footer_html?: string | null
          header_html?: string | null
          id?: string
          template_id: string
          tenant_id: string
          variables_used?: string[] | null
          version_number: number
        }
        Update: {
          change_summary?: string | null
          content_html?: string
          created_at?: string
          created_by?: string | null
          footer_html?: string | null
          header_html?: string | null
          id?: string
          template_id?: string
          tenant_id?: string
          variables_used?: string[] | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_template_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates: {
        Row: {
          created_at: string
          html_template: string | null
          id: string
          is_active: boolean | null
          name: string
          tenant_id: string
          type: Database["public"]["Enums"]["document_type"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          html_template?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          tenant_id: string
          type: Database["public"]["Enums"]["document_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          html_template?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          tenant_id?: string
          type?: Database["public"]["Enums"]["document_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates_v2: {
        Row: {
          created_at: string
          created_by: string | null
          current_version_id: string | null
          description: string | null
          document_type: string
          id: string
          is_default: boolean | null
          name: string
          requires_approval: boolean | null
          requires_signature: boolean | null
          status: Database["public"]["Enums"]["doc_template_status"]
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          description?: string | null
          document_type: string
          id?: string
          is_default?: boolean | null
          name: string
          requires_approval?: boolean | null
          requires_signature?: boolean | null
          status?: Database["public"]["Enums"]["doc_template_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          description?: string | null
          document_type?: string
          id?: string
          is_default?: boolean | null
          name?: string
          requires_approval?: boolean | null
          requires_signature?: boolean | null
          status?: Database["public"]["Enums"]["doc_template_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_v2_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      generated_documents: {
        Row: {
          agreement_id: string | null
          approval_notes: string | null
          approved_at: string | null
          approved_by: string | null
          case_id: string
          closed_at: string | null
          content_html: string
          created_at: string
          debt_id: string | null
          debtor_id: string
          deleted_at: string | null
          deleted_by: string | null
          document_number: string
          document_type: string
          document_version: number | null
          file_path: string | null
          generated_at: string
          generated_by: string | null
          id: string
          negotiation_trail_id: string | null
          parent_document_id: string | null
          proposal_id: string | null
          refusal_reason: string | null
          refused_at: string | null
          refused_by: string | null
          sent_at: string | null
          sent_by: string | null
          sent_via: Database["public"]["Enums"]["doc_send_channel"] | null
          signature_certificate_authority: string | null
          signature_certificate_serial: string | null
          signature_legal_reference: string | null
          signature_legal_strength: string | null
          signature_provider: string | null
          signature_signer_cpf: string | null
          signed_at: string | null
          signed_confirmation: string | null
          status: Database["public"]["Enums"]["generated_doc_status"]
          superseded_by: string | null
          template_id: string | null
          template_version_id: string | null
          tenant_id: string
          updated_at: string
          variables_snapshot: Json
          version_reason: string | null
        }
        Insert: {
          agreement_id?: string | null
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          case_id: string
          closed_at?: string | null
          content_html?: string
          created_at?: string
          debt_id?: string | null
          debtor_id: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_number: string
          document_type: string
          document_version?: number | null
          file_path?: string | null
          generated_at?: string
          generated_by?: string | null
          id?: string
          negotiation_trail_id?: string | null
          parent_document_id?: string | null
          proposal_id?: string | null
          refusal_reason?: string | null
          refused_at?: string | null
          refused_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: Database["public"]["Enums"]["doc_send_channel"] | null
          signature_certificate_authority?: string | null
          signature_certificate_serial?: string | null
          signature_legal_reference?: string | null
          signature_legal_strength?: string | null
          signature_provider?: string | null
          signature_signer_cpf?: string | null
          signed_at?: string | null
          signed_confirmation?: string | null
          status?: Database["public"]["Enums"]["generated_doc_status"]
          superseded_by?: string | null
          template_id?: string | null
          template_version_id?: string | null
          tenant_id: string
          updated_at?: string
          variables_snapshot?: Json
          version_reason?: string | null
        }
        Update: {
          agreement_id?: string | null
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          case_id?: string
          closed_at?: string | null
          content_html?: string
          created_at?: string
          debt_id?: string | null
          debtor_id?: string
          deleted_at?: string | null
          deleted_by?: string | null
          document_number?: string
          document_type?: string
          document_version?: number | null
          file_path?: string | null
          generated_at?: string
          generated_by?: string | null
          id?: string
          negotiation_trail_id?: string | null
          parent_document_id?: string | null
          proposal_id?: string | null
          refusal_reason?: string | null
          refused_at?: string | null
          refused_by?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: Database["public"]["Enums"]["doc_send_channel"] | null
          signature_certificate_authority?: string | null
          signature_certificate_serial?: string | null
          signature_legal_reference?: string | null
          signature_legal_strength?: string | null
          signature_provider?: string | null
          signature_signer_cpf?: string | null
          signed_at?: string | null
          signed_confirmation?: string | null
          status?: Database["public"]["Enums"]["generated_doc_status"]
          superseded_by?: string | null
          template_id?: string | null
          template_version_id?: string | null
          tenant_id?: string
          updated_at?: string
          variables_snapshot?: Json
          version_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "generated_documents_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_parent_document_id_fkey"
            columns: ["parent_document_id"]
            isOneToOne: false
            referencedRelation: "generated_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "generated_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "document_template_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      google_oauth_tokens: {
        Row: {
          access_token: string
          calendar_id: string | null
          created_at: string | null
          id: string
          refresh_token: string
          tenant_id: string
          token_expiry: string
          updated_at: string | null
        }
        Insert: {
          access_token: string
          calendar_id?: string | null
          created_at?: string | null
          id?: string
          refresh_token: string
          tenant_id: string
          token_expiry: string
          updated_at?: string | null
        }
        Update: {
          access_token?: string
          calendar_id?: string | null
          created_at?: string | null
          id?: string
          refresh_token?: string
          tenant_id?: string
          token_expiry?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "google_oauth_tokens_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      idempotency_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          idempotency_key: string
          operation_type: string
          request_hash: string
          response_payload: Json
          response_status: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          idempotency_key: string
          operation_type: string
          request_hash?: string
          response_payload?: Json
          response_status?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          idempotency_key?: string
          operation_type?: string
          request_hash?: string
          response_payload?: Json
          response_status?: number
        }
        Relationships: []
      }
      import_batches: {
        Row: {
          alert_rows: number | null
          column_mapping: Json | null
          conflict_rows: number | null
          created_at: string
          duplicate_rows: number | null
          file_hash: string | null
          file_name: string
          finished_at: string | null
          global_strategy:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          id: string
          imported_by: string | null
          imported_rows: number | null
          invalid_rows: number | null
          portfolio_id: string | null
          rollback_available: boolean | null
          rollback_available_until: string | null
          rollback_reason: string | null
          rolled_back_at: string | null
          rolled_back_by: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["import_batch_status"] | null
          tenant_id: string
          total_rows: number | null
          updated_at: string
          valid_rows: number | null
        }
        Insert: {
          alert_rows?: number | null
          column_mapping?: Json | null
          conflict_rows?: number | null
          created_at?: string
          duplicate_rows?: number | null
          file_hash?: string | null
          file_name: string
          finished_at?: string | null
          global_strategy?:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          id?: string
          imported_by?: string | null
          imported_rows?: number | null
          invalid_rows?: number | null
          portfolio_id?: string | null
          rollback_available?: boolean | null
          rollback_available_until?: string | null
          rollback_reason?: string | null
          rolled_back_at?: string | null
          rolled_back_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["import_batch_status"] | null
          tenant_id: string
          total_rows?: number | null
          updated_at?: string
          valid_rows?: number | null
        }
        Update: {
          alert_rows?: number | null
          column_mapping?: Json | null
          conflict_rows?: number | null
          created_at?: string
          duplicate_rows?: number | null
          file_hash?: string | null
          file_name?: string
          finished_at?: string | null
          global_strategy?:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          id?: string
          imported_by?: string | null
          imported_rows?: number | null
          invalid_rows?: number | null
          portfolio_id?: string | null
          rollback_available?: boolean | null
          rollback_available_until?: string | null
          rollback_reason?: string | null
          rolled_back_at?: string | null
          rolled_back_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["import_batch_status"] | null
          tenant_id?: string
          total_rows?: number | null
          updated_at?: string
          valid_rows?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "import_batches_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "client_portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_batches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      import_conflict_reviews: {
        Row: {
          created_at: string
          decision: Database["public"]["Enums"]["conflict_decision_type"] | null
          id: string
          import_row_id: string
          notes: string | null
          resolved_at: string | null
          reviewed_by: string | null
          tenant_id: string
        }
        Insert: {
          created_at?: string
          decision?:
            | Database["public"]["Enums"]["conflict_decision_type"]
            | null
          id?: string
          import_row_id: string
          notes?: string | null
          resolved_at?: string | null
          reviewed_by?: string | null
          tenant_id: string
        }
        Update: {
          created_at?: string
          decision?:
            | Database["public"]["Enums"]["conflict_decision_type"]
            | null
          id?: string
          import_row_id?: string
          notes?: string | null
          resolved_at?: string | null
          reviewed_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_conflict_reviews_import_row_id_fkey"
            columns: ["import_row_id"]
            isOneToOne: false
            referencedRelation: "import_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_conflict_reviews_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      import_rows: {
        Row: {
          batch_id: string
          created_at: string
          data_quality_flag:
            | Database["public"]["Enums"]["data_quality_flag"]
            | null
          data_quality_score: number | null
          duplication_status:
            | Database["public"]["Enums"]["duplication_status_type"]
            | null
          errors: Json | null
          id: string
          mapped_data: Json | null
          processed: boolean | null
          processed_at: string | null
          raw_data: Json | null
          resulting_case_id: string | null
          resulting_debt_id: string | null
          resulting_debtor_id: string | null
          row_number: number
          strategy_applied:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          tenant_id: string
          validation_status:
            | Database["public"]["Enums"]["validation_status_type"]
            | null
        }
        Insert: {
          batch_id: string
          created_at?: string
          data_quality_flag?:
            | Database["public"]["Enums"]["data_quality_flag"]
            | null
          data_quality_score?: number | null
          duplication_status?:
            | Database["public"]["Enums"]["duplication_status_type"]
            | null
          errors?: Json | null
          id?: string
          mapped_data?: Json | null
          processed?: boolean | null
          processed_at?: string | null
          raw_data?: Json | null
          resulting_case_id?: string | null
          resulting_debt_id?: string | null
          resulting_debtor_id?: string | null
          row_number: number
          strategy_applied?:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          tenant_id: string
          validation_status?:
            | Database["public"]["Enums"]["validation_status_type"]
            | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          data_quality_flag?:
            | Database["public"]["Enums"]["data_quality_flag"]
            | null
          data_quality_score?: number | null
          duplication_status?:
            | Database["public"]["Enums"]["duplication_status_type"]
            | null
          errors?: Json | null
          id?: string
          mapped_data?: Json | null
          processed?: boolean | null
          processed_at?: string | null
          raw_data?: Json | null
          resulting_case_id?: string | null
          resulting_debt_id?: string | null
          resulting_debtor_id?: string | null
          row_number?: number
          strategy_applied?:
            | Database["public"]["Enums"]["import_strategy_type"]
            | null
          tenant_id?: string
          validation_status?:
            | Database["public"]["Enums"]["validation_status_type"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_rows_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_configs: {
        Row: {
          active_adapter: string
          circuit_breaker_open_until: string | null
          circuit_breaker_threshold: number
          config_params: Json | null
          consecutive_failures: number
          created_at: string
          credentials_configured: boolean
          id: string
          integration_type: Database["public"]["Enums"]["integration_type"]
          is_mock: boolean
          last_failure_at: string | null
          last_failure_error: string | null
          last_success_at: string | null
          max_retries: number
          privacy_mask_fields: string[] | null
          status: Database["public"]["Enums"]["integration_status"]
          tenant_id: string
          timeout_seconds: number
          updated_at: string | null
          updated_by: string | null
          webhook_url: string | null
          webhook_verified: boolean
        }
        Insert: {
          active_adapter?: string
          circuit_breaker_open_until?: string | null
          circuit_breaker_threshold?: number
          config_params?: Json | null
          consecutive_failures?: number
          created_at?: string
          credentials_configured?: boolean
          id?: string
          integration_type: Database["public"]["Enums"]["integration_type"]
          is_mock?: boolean
          last_failure_at?: string | null
          last_failure_error?: string | null
          last_success_at?: string | null
          max_retries?: number
          privacy_mask_fields?: string[] | null
          status?: Database["public"]["Enums"]["integration_status"]
          tenant_id: string
          timeout_seconds?: number
          updated_at?: string | null
          updated_by?: string | null
          webhook_url?: string | null
          webhook_verified?: boolean
        }
        Update: {
          active_adapter?: string
          circuit_breaker_open_until?: string | null
          circuit_breaker_threshold?: number
          config_params?: Json | null
          consecutive_failures?: number
          created_at?: string
          credentials_configured?: boolean
          id?: string
          integration_type?: Database["public"]["Enums"]["integration_type"]
          is_mock?: boolean
          last_failure_at?: string | null
          last_failure_error?: string | null
          last_success_at?: string | null
          max_retries?: number
          privacy_mask_fields?: string[] | null
          status?: Database["public"]["Enums"]["integration_status"]
          tenant_id?: string
          timeout_seconds?: number
          updated_at?: string | null
          updated_by?: string | null
          webhook_url?: string | null
          webhook_verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "integration_configs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_logs: {
        Row: {
          adapter_used: string
          case_id: string | null
          created_at: string
          debtor_id: string | null
          duration_ms: number | null
          edge_function_name: string
          error_category:
            | Database["public"]["Enums"]["integration_error_category"]
            | null
          error_code: string | null
          error_message: string | null
          http_status_code: number | null
          id: string
          integration_type: string
          is_mock: boolean
          log_number: string
          max_retries: number
          method_called: string
          next_retry_at: string | null
          occurred_at: string
          reference_entity_id: string | null
          reference_entity_type: string | null
          request_id: string | null
          request_payload: Json | null
          response_payload: Json | null
          retry_count: number
          status: Database["public"]["Enums"]["integration_log_status"]
          tenant_id: string
          triggered_by: string | null
          triggered_by_type: Database["public"]["Enums"]["integration_trigger_type"]
        }
        Insert: {
          adapter_used: string
          case_id?: string | null
          created_at?: string
          debtor_id?: string | null
          duration_ms?: number | null
          edge_function_name: string
          error_category?:
            | Database["public"]["Enums"]["integration_error_category"]
            | null
          error_code?: string | null
          error_message?: string | null
          http_status_code?: number | null
          id?: string
          integration_type: string
          is_mock: boolean
          log_number: string
          max_retries: number
          method_called: string
          next_retry_at?: string | null
          occurred_at: string
          reference_entity_id?: string | null
          reference_entity_type?: string | null
          request_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          retry_count?: number
          status: Database["public"]["Enums"]["integration_log_status"]
          tenant_id: string
          triggered_by?: string | null
          triggered_by_type: Database["public"]["Enums"]["integration_trigger_type"]
        }
        Update: {
          adapter_used?: string
          case_id?: string | null
          created_at?: string
          debtor_id?: string | null
          duration_ms?: number | null
          edge_function_name?: string
          error_category?:
            | Database["public"]["Enums"]["integration_error_category"]
            | null
          error_code?: string | null
          error_message?: string | null
          http_status_code?: number | null
          id?: string
          integration_type?: string
          is_mock?: boolean
          log_number?: string
          max_retries?: number
          method_called?: string
          next_retry_at?: string | null
          occurred_at?: string
          reference_entity_id?: string | null
          reference_entity_type?: string | null
          request_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          retry_count?: number
          status?: Database["public"]["Enums"]["integration_log_status"]
          tenant_id?: string
          triggered_by?: string | null
          triggered_by_type?: Database["public"]["Enums"]["integration_trigger_type"]
        }
        Relationships: [
          {
            foreignKeyName: "integration_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      interest_fee_config: {
        Row: {
          calculation_basis: string
          company_id: string
          daily_interest_rate: number | null
          id: string
          interest_calculation_method: string
          late_fee_percent: number
          max_total_charges_percent: number
          monthly_interest_rate: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          calculation_basis?: string
          company_id: string
          daily_interest_rate?: number | null
          id?: string
          interest_calculation_method?: string
          late_fee_percent?: number
          max_total_charges_percent?: number
          monthly_interest_rate?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calculation_basis?: string
          company_id?: string
          daily_interest_rate?: number | null
          id?: string
          interest_calculation_method?: string
          late_fee_percent?: number
          max_total_charges_percent?: number
          monthly_interest_rate?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          full_name: string | null
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
          status: string | null
          tenant_id: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: string | null
          tenant_id: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: string | null
          tenant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mass_dispatch_campaigns: {
        Row: {
          blocked_count: number | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          daily_limit: number | null
          failed_count: number | null
          filters: Json | null
          id: string
          interval_seconds: number | null
          name: string
          portfolio_id: string | null
          sent_count: number | null
          started_at: string | null
          status: string
          template_content: string
          template_id: string | null
          tenant_id: string
          total_recipients: number | null
        }
        Insert: {
          blocked_count?: number | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_limit?: number | null
          failed_count?: number | null
          filters?: Json | null
          id?: string
          interval_seconds?: number | null
          name?: string
          portfolio_id?: string | null
          sent_count?: number | null
          started_at?: string | null
          status?: string
          template_content: string
          template_id?: string | null
          tenant_id: string
          total_recipients?: number | null
        }
        Update: {
          blocked_count?: number | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_limit?: number | null
          failed_count?: number | null
          filters?: Json | null
          id?: string
          interval_seconds?: number | null
          name?: string
          portfolio_id?: string | null
          sent_count?: number | null
          started_at?: string | null
          status?: string
          template_content?: string
          template_id?: string | null
          tenant_id?: string
          total_recipients?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mass_dispatch_campaigns_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mass_dispatch_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mass_dispatch_campaigns_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mass_dispatch_logs: {
        Row: {
          campaign_id: string
          case_id: string | null
          created_at: string | null
          debtor_id: string
          failure_reason: string | null
          id: string
          message_sent: string | null
          phone: string | null
          sent_at: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          campaign_id: string
          case_id?: string | null
          created_at?: string | null
          debtor_id: string
          failure_reason?: string | null
          id?: string
          message_sent?: string | null
          phone?: string | null
          sent_at?: string | null
          status?: string
          tenant_id: string
        }
        Update: {
          campaign_id?: string
          case_id?: string | null
          created_at?: string | null
          debtor_id?: string
          failure_reason?: string | null
          id?: string
          message_sent?: string | null
          phone?: string | null
          sent_at?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mass_dispatch_logs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "mass_dispatch_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mass_dispatch_logs_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mass_dispatch_logs_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mass_dispatch_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      message_queue: {
        Row: {
          case_id: string | null
          channel: string
          created_at: string
          debtor_id: string
          error_message: string | null
          id: string
          max_retries: number
          message_content: string | null
          message_id: string | null
          processed_at: string | null
          raw_payload: Json | null
          retry_count: number
          sender_phone: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          case_id?: string | null
          channel?: string
          created_at?: string
          debtor_id: string
          error_message?: string | null
          id?: string
          max_retries?: number
          message_content?: string | null
          message_id?: string | null
          processed_at?: string | null
          raw_payload?: Json | null
          retry_count?: number
          sender_phone?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          case_id?: string | null
          channel?: string
          created_at?: string
          debtor_id?: string
          error_message?: string | null
          id?: string
          max_retries?: number
          message_content?: string | null
          message_id?: string | null
          processed_at?: string | null
          raw_payload?: Json | null
          retry_count?: number
          sender_phone?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_queue_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_queue_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_queue_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          category: string | null
          channel: Database["public"]["Enums"]["channel_type"]
          created_at: string
          id: string
          is_active: boolean | null
          is_approved: boolean | null
          name: string
          subject: string | null
          tenant_id: string
          updated_at: string
          variables: string[] | null
        }
        Insert: {
          body: string
          category?: string | null
          channel: Database["public"]["Enums"]["channel_type"]
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_approved?: boolean | null
          name: string
          subject?: string | null
          tenant_id: string
          updated_at?: string
          variables?: string[] | null
        }
        Update: {
          body?: string
          category?: string | null
          channel?: Database["public"]["Enums"]["channel_type"]
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_approved?: boolean | null
          name?: string
          subject?: string | null
          tenant_id?: string
          updated_at?: string
          variables?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "message_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      neg_installments: {
        Row: {
          agreement_id: string
          alert_sent_1d: boolean | null
          alert_sent_3d: boolean | null
          alert_sent_on_due: boolean | null
          alert_sent_overdue: boolean | null
          boleto_id: string | null
          case_id: string
          created_at: string
          due_date: string
          id: string
          installment_number: number
          overdue_days: number | null
          overdue_since: string | null
          paid_at: string | null
          paid_value: number | null
          payment_channel:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          registered_by: string | null
          status: Database["public"]["Enums"]["installment_detail_status"]
          tenant_id: string
          updated_at: string
          value: number
        }
        Insert: {
          agreement_id: string
          alert_sent_1d?: boolean | null
          alert_sent_3d?: boolean | null
          alert_sent_on_due?: boolean | null
          alert_sent_overdue?: boolean | null
          boleto_id?: string | null
          case_id: string
          created_at?: string
          due_date: string
          id?: string
          installment_number: number
          overdue_days?: number | null
          overdue_since?: string | null
          paid_at?: string | null
          paid_value?: number | null
          payment_channel?:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["installment_detail_status"]
          tenant_id: string
          updated_at?: string
          value: number
        }
        Update: {
          agreement_id?: string
          alert_sent_1d?: boolean | null
          alert_sent_3d?: boolean | null
          alert_sent_on_due?: boolean | null
          alert_sent_overdue?: boolean | null
          boleto_id?: string | null
          case_id?: string
          created_at?: string
          due_date?: string
          id?: string
          installment_number?: number
          overdue_days?: number | null
          overdue_since?: string | null
          paid_at?: string | null
          paid_value?: number | null
          payment_channel?:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["installment_detail_status"]
          tenant_id?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "neg_installments_agreement_id_fkey"
            columns: ["agreement_id"]
            isOneToOne: false
            referencedRelation: "negotiation_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "neg_installments_boleto_id_fkey"
            columns: ["boleto_id"]
            isOneToOne: false
            referencedRelation: "case_boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "neg_installments_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "neg_installments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      negativation_configs: {
        Row: {
          active: boolean
          approval_min_role: string
          auto_negativate_after_days: number
          auto_remove_after_payment: boolean
          id: string
          min_debt_value_for_negativation: number
          notification_channel: string
          prior_notification_days: number
          provider: string
          removal_deadline_business_days: number
          requires_approval: boolean
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          approval_min_role?: string
          auto_negativate_after_days?: number
          auto_remove_after_payment?: boolean
          id?: string
          min_debt_value_for_negativation?: number
          notification_channel?: string
          prior_notification_days?: number
          provider?: string
          removal_deadline_business_days?: number
          requires_approval?: boolean
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          approval_min_role?: string
          auto_negativate_after_days?: number
          auto_remove_after_payment?: boolean
          id?: string
          min_debt_value_for_negativation?: number
          notification_channel?: string
          prior_notification_days?: number
          provider?: string
          removal_deadline_business_days?: number
          requires_approval?: boolean
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "negativation_configs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      negativation_protest_events: {
        Row: {
          created_at: string
          description: string
          event_type: string
          id: string
          metadata: Json | null
          new_status: string | null
          performed_by: string | null
          performer_type: string
          previous_status: string | null
          reference_id: string
          reference_type: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          description: string
          event_type: string
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: string
          previous_status?: string | null
          reference_id: string
          reference_type: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          description?: string
          event_type?: string
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: string
          previous_status?: string | null
          reference_id?: string
          reference_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "negativation_protest_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      negativation_records: {
        Row: {
          activated_at: string | null
          anuencia_letter_path: string | null
          approval_request_id: string | null
          approved_at: string | null
          approved_by: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          case_id: string
          created_at: string
          created_by: string
          days_overdue: number
          debt_due_date: string
          debt_id: string
          debt_origin_date: string
          debt_value: number
          debtor_id: string
          expiration_alert_sent: boolean
          expiration_date: string | null
          failed_at: string | null
          failure_reason: string | null
          id: string
          negativation_number: string
          payment_received_at: string | null
          prior_notification_channel: string | null
          prior_notification_deadline: string | null
          prior_notification_sent_at: string | null
          provider: string
          provider_reference_id: string | null
          provider_response: Json | null
          provider_submission_payload: Json | null
          removal_deadline: string | null
          removal_proof_path: string | null
          removed_at: string | null
          status: string
          submitted_at: string | null
          tenant_id: string
          updated_at: string
          wallet_id: string | null
        }
        Insert: {
          activated_at?: string | null
          anuencia_letter_path?: string | null
          approval_request_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id: string
          created_at?: string
          created_by: string
          days_overdue: number
          debt_due_date: string
          debt_id: string
          debt_origin_date: string
          debt_value: number
          debtor_id: string
          expiration_alert_sent?: boolean
          expiration_date?: string | null
          failed_at?: string | null
          failure_reason?: string | null
          id?: string
          negativation_number: string
          payment_received_at?: string | null
          prior_notification_channel?: string | null
          prior_notification_deadline?: string | null
          prior_notification_sent_at?: string | null
          provider: string
          provider_reference_id?: string | null
          provider_response?: Json | null
          provider_submission_payload?: Json | null
          removal_deadline?: string | null
          removal_proof_path?: string | null
          removed_at?: string | null
          status?: string
          submitted_at?: string | null
          tenant_id: string
          updated_at?: string
          wallet_id?: string | null
        }
        Update: {
          activated_at?: string | null
          anuencia_letter_path?: string | null
          approval_request_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_id?: string
          created_at?: string
          created_by?: string
          days_overdue?: number
          debt_due_date?: string
          debt_id?: string
          debt_origin_date?: string
          debt_value?: number
          debtor_id?: string
          expiration_alert_sent?: boolean
          expiration_date?: string | null
          failed_at?: string | null
          failure_reason?: string | null
          id?: string
          negativation_number?: string
          payment_received_at?: string | null
          prior_notification_channel?: string | null
          prior_notification_deadline?: string | null
          prior_notification_sent_at?: string | null
          provider?: string
          provider_reference_id?: string | null
          provider_response?: Json | null
          provider_submission_payload?: Json | null
          removal_deadline?: string | null
          removal_proof_path?: string | null
          removed_at?: string | null
          status?: string
          submitted_at?: string | null
          tenant_id?: string
          updated_at?: string
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "negativation_records_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negativation_records_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negativation_records_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      negotiation_agreements: {
        Row: {
          agreed_total_value: number
          agreement_number: string
          auto_document_id: string | null
          auto_document_status: string | null
          broken_at: string | null
          broken_installment_id: string | null
          broken_reason: string | null
          case_id: string
          completed_at: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          discount_applied: number | null
          document_id: string | null
          entry_due_date: string | null
          entry_paid_at: string | null
          entry_value: number | null
          formalized_at: string | null
          formalized_by: string | null
          id: string
          installment_value: number
          modality: Database["public"]["Enums"]["payment_modality"]
          original_debt_value: number
          proposal_id: string
          renegotiation_parent_id: string | null
          status: Database["public"]["Enums"]["agreement_detail_status"]
          tenant_id: string
          total_installments: number
          trail_id: string
          updated_at: string
        }
        Insert: {
          agreed_total_value: number
          agreement_number: string
          auto_document_id?: string | null
          auto_document_status?: string | null
          broken_at?: string | null
          broken_installment_id?: string | null
          broken_reason?: string | null
          case_id: string
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount_applied?: number | null
          document_id?: string | null
          entry_due_date?: string | null
          entry_paid_at?: string | null
          entry_value?: number | null
          formalized_at?: string | null
          formalized_by?: string | null
          id?: string
          installment_value: number
          modality?: Database["public"]["Enums"]["payment_modality"]
          original_debt_value: number
          proposal_id: string
          renegotiation_parent_id?: string | null
          status?: Database["public"]["Enums"]["agreement_detail_status"]
          tenant_id: string
          total_installments?: number
          trail_id: string
          updated_at?: string
        }
        Update: {
          agreed_total_value?: number
          agreement_number?: string
          auto_document_id?: string | null
          auto_document_status?: string | null
          broken_at?: string | null
          broken_installment_id?: string | null
          broken_reason?: string | null
          case_id?: string
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount_applied?: number | null
          document_id?: string | null
          entry_due_date?: string | null
          entry_paid_at?: string | null
          entry_value?: number | null
          formalized_at?: string | null
          formalized_by?: string | null
          id?: string
          installment_value?: number
          modality?: Database["public"]["Enums"]["payment_modality"]
          original_debt_value?: number
          proposal_id?: string
          renegotiation_parent_id?: string | null
          status?: Database["public"]["Enums"]["agreement_detail_status"]
          tenant_id?: string
          total_installments?: number
          trail_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "negotiation_agreements_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_agreements_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "case_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_agreements_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_agreements_renegotiation_parent_id_fkey"
            columns: ["renegotiation_parent_id"]
            isOneToOne: false
            referencedRelation: "negotiation_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_agreements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_agreements_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      negotiation_events: {
        Row: {
          created_at: string
          description: string
          event_type: Database["public"]["Enums"]["neg_event_type"]
          id: string
          metadata: Json | null
          new_status: string | null
          performed_by: string | null
          performer_type: Database["public"]["Enums"]["neg_performer_type"]
          previous_status: string | null
          reference_id: string | null
          reference_type: string | null
          tenant_id: string
          trail_id: string
        }
        Insert: {
          created_at?: string
          description: string
          event_type: Database["public"]["Enums"]["neg_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["neg_performer_type"]
          previous_status?: string | null
          reference_id?: string | null
          reference_type?: string | null
          tenant_id: string
          trail_id: string
        }
        Update: {
          created_at?: string
          description?: string
          event_type?: Database["public"]["Enums"]["neg_event_type"]
          id?: string
          metadata?: Json | null
          new_status?: string | null
          performed_by?: string | null
          performer_type?: Database["public"]["Enums"]["neg_performer_type"]
          previous_status?: string | null
          reference_id?: string | null
          reference_type?: string | null
          tenant_id?: string
          trail_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "negotiation_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_events_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      negotiation_trails: {
        Row: {
          assigned_to: string | null
          case_id: string
          closed_at: string | null
          closure_reason: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          last_activity_at: string | null
          opened_at: string | null
          opened_by: string | null
          risk_alerts: Json | null
          status: Database["public"]["Enums"]["neg_trail_status"]
          tenant_id: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          case_id: string
          closed_at?: string | null
          closure_reason?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          last_activity_at?: string | null
          opened_at?: string | null
          opened_by?: string | null
          risk_alerts?: Json | null
          status?: Database["public"]["Enums"]["neg_trail_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          case_id?: string
          closed_at?: string | null
          closure_reason?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          last_activity_at?: string | null
          opened_at?: string | null
          opened_by?: string | null
          risk_alerts?: Json | null
          status?: Database["public"]["Enums"]["neg_trail_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "negotiation_trails_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: true
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiation_trails_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      negotiations: {
        Row: {
          agreement_document_url: string | null
          approval_status: Database["public"]["Enums"]["approval_status"] | null
          approved_at: string | null
          approved_by: string | null
          case_id: string
          confession_document_url: string | null
          created_at: string
          debt_id: string | null
          debtor_id: string
          discount_amount: number | null
          discount_percent: number | null
          expiration_date: string | null
          final_amount: number
          first_due_date: string | null
          id: string
          installment_plan: Json | null
          installments: number | null
          notes: string | null
          original_total: number
          proposed_by: string | null
          requires_approval: boolean | null
          status: Database["public"]["Enums"]["negotiation_status"] | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          agreement_document_url?: string | null
          approval_status?:
            | Database["public"]["Enums"]["approval_status"]
            | null
          approved_at?: string | null
          approved_by?: string | null
          case_id: string
          confession_document_url?: string | null
          created_at?: string
          debt_id?: string | null
          debtor_id: string
          discount_amount?: number | null
          discount_percent?: number | null
          expiration_date?: string | null
          final_amount: number
          first_due_date?: string | null
          id?: string
          installment_plan?: Json | null
          installments?: number | null
          notes?: string | null
          original_total: number
          proposed_by?: string | null
          requires_approval?: boolean | null
          status?: Database["public"]["Enums"]["negotiation_status"] | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          agreement_document_url?: string | null
          approval_status?:
            | Database["public"]["Enums"]["approval_status"]
            | null
          approved_at?: string | null
          approved_by?: string | null
          case_id?: string
          confession_document_url?: string | null
          created_at?: string
          debt_id?: string | null
          debtor_id?: string
          discount_amount?: number | null
          discount_percent?: number | null
          expiration_date?: string | null
          final_amount?: number
          first_due_date?: string | null
          id?: string
          installment_plan?: Json | null
          installments?: number | null
          notes?: string | null
          original_total?: number
          proposed_by?: string | null
          requires_approval?: boolean | null
          status?: Database["public"]["Enums"]["negotiation_status"] | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "negotiations_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiations_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiations_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "negotiations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          browser_notifications_enabled: boolean
          email_digest_enabled: boolean
          email_digest_time: string
          id: string
          preferences: Json
          sound_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          browser_notifications_enabled?: boolean
          email_digest_enabled?: boolean
          email_digest_time?: string
          id?: string
          preferences?: Json
          sound_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          browser_notifications_enabled?: boolean
          email_digest_enabled?: boolean
          email_digest_time?: string
          id?: string
          preferences?: Json
          sound_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action_url: string | null
          body: string | null
          company_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          expires_at: string | null
          id: string
          is_read: boolean | null
          message: string | null
          notification_type: string | null
          priority: string
          read_at: string | null
          reference_id: string | null
          reference_type: string | null
          tenant_id: string
          title: string
          type: string
          user_id: string
        }
        Insert: {
          action_url?: string | null
          body?: string | null
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          notification_type?: string | null
          priority?: string
          read_at?: string | null
          reference_id?: string | null
          reference_type?: string | null
          tenant_id: string
          title: string
          type: string
          user_id: string
        }
        Update: {
          action_url?: string | null
          body?: string | null
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          expires_at?: string | null
          id?: string
          is_read?: boolean | null
          message?: string | null
          notification_type?: string | null
          priority?: string
          read_at?: string | null
          reference_id?: string | null
          reference_type?: string | null
          tenant_id?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      objections: {
        Row: {
          created_at: string
          description: string
          id: string
          objection_type: Database["public"]["Enums"]["objection_type"]
          registered_by: string | null
          resolved: boolean | null
          resolved_at: string | null
          response_given: string | null
          tenant_id: string
          trail_id: string
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          objection_type?: Database["public"]["Enums"]["objection_type"]
          registered_by?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          response_given?: string | null
          tenant_id: string
          trail_id: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          objection_type?: Database["public"]["Enums"]["objection_type"]
          registered_by?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          response_given?: string | null
          tenant_id?: string
          trail_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "objections_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objections_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      outbound_webhook_configs: {
        Row: {
          active: boolean | null
          company_id: string
          created_at: string
          created_by: string
          events: string[]
          id: string
          name: string
          retry_count: number | null
          secret_key_ref: string
          timeout_seconds: number | null
          updated_at: string
          url: string
          wallet_id: string | null
        }
        Insert: {
          active?: boolean | null
          company_id: string
          created_at?: string
          created_by: string
          events: string[]
          id?: string
          name: string
          retry_count?: number | null
          secret_key_ref: string
          timeout_seconds?: number | null
          updated_at?: string
          url: string
          wallet_id?: string | null
        }
        Update: {
          active?: boolean | null
          company_id?: string
          created_at?: string
          created_by?: string
          events?: string[]
          id?: string
          name?: string
          retry_count?: number | null
          secret_key_ref?: string
          timeout_seconds?: number | null
          updated_at?: string
          url?: string
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outbound_webhook_configs_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      outbound_webhook_deliveries: {
        Row: {
          attempt_count: number | null
          config_id: string
          created_at: string
          delivered_at: string | null
          event_id: string
          event_type: string
          id: string
          last_attempt_at: string | null
          last_http_status: number | null
          last_response_body: string | null
          next_retry_at: string | null
          payload: Json
          status: string | null
        }
        Insert: {
          attempt_count?: number | null
          config_id: string
          created_at?: string
          delivered_at?: string | null
          event_id: string
          event_type: string
          id?: string
          last_attempt_at?: string | null
          last_http_status?: number | null
          last_response_body?: string | null
          next_retry_at?: string | null
          payload: Json
          status?: string | null
        }
        Update: {
          attempt_count?: number | null
          config_id?: string
          created_at?: string
          delivered_at?: string | null
          event_id?: string
          event_type?: string
          id?: string
          last_attempt_at?: string | null
          last_http_status?: number | null
          last_response_body?: string | null
          next_retry_at?: string | null
          payload?: Json
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outbound_webhook_deliveries_config_id_fkey"
            columns: ["config_id"]
            isOneToOne: false
            referencedRelation: "outbound_webhook_configs"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_promises: {
        Row: {
          alert_sent_24h: boolean | null
          alert_sent_48h: boolean | null
          alert_sent_on_day: boolean | null
          boleto_id: string | null
          broken_at: string | null
          broken_reason: string | null
          case_id: string
          confirmation_channel:
            | Database["public"]["Enums"]["promise_confirm_channel"]
            | null
          confirmation_transcript: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          fulfilled_at: string | null
          fulfilled_value: number | null
          id: string
          payment_channel:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          promised_date: string
          promised_value: number
          proposal_id: string | null
          registered_by: string | null
          status: Database["public"]["Enums"]["promise_detail_status"]
          tenant_id: string
          trail_id: string
          updated_at: string
        }
        Insert: {
          alert_sent_24h?: boolean | null
          alert_sent_48h?: boolean | null
          alert_sent_on_day?: boolean | null
          boleto_id?: string | null
          broken_at?: string | null
          broken_reason?: string | null
          case_id: string
          confirmation_channel?:
            | Database["public"]["Enums"]["promise_confirm_channel"]
            | null
          confirmation_transcript?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          fulfilled_at?: string | null
          fulfilled_value?: number | null
          id?: string
          payment_channel?:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          promised_date: string
          promised_value: number
          proposal_id?: string | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["promise_detail_status"]
          tenant_id: string
          trail_id: string
          updated_at?: string
        }
        Update: {
          alert_sent_24h?: boolean | null
          alert_sent_48h?: boolean | null
          alert_sent_on_day?: boolean | null
          boleto_id?: string | null
          broken_at?: string | null
          broken_reason?: string | null
          case_id?: string
          confirmation_channel?:
            | Database["public"]["Enums"]["promise_confirm_channel"]
            | null
          confirmation_transcript?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          fulfilled_at?: string | null
          fulfilled_value?: number | null
          id?: string
          payment_channel?:
            | Database["public"]["Enums"]["promise_payment_channel"]
            | null
          promised_date?: string
          promised_value?: number
          proposal_id?: string | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["promise_detail_status"]
          tenant_id?: string
          trail_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_promises_boleto_id_fkey"
            columns: ["boleto_id"]
            isOneToOne: false
            referencedRelation: "case_boletos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_promises_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_expected: number
          amount_paid: number | null
          boleto_barcode: string | null
          boleto_url: string | null
          created_at: string
          debt_id: string | null
          due_date: string
          gateway_reference: string | null
          id: string
          installment_number: number
          negotiation_id: string
          paid_at: string | null
          payment_method: string | null
          reconciled: boolean | null
          reconciled_at: string | null
          status: Database["public"]["Enums"]["payment_status"] | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          amount_expected: number
          amount_paid?: number | null
          boleto_barcode?: string | null
          boleto_url?: string | null
          created_at?: string
          debt_id?: string | null
          due_date: string
          gateway_reference?: string | null
          id?: string
          installment_number: number
          negotiation_id: string
          paid_at?: string | null
          payment_method?: string | null
          reconciled?: boolean | null
          reconciled_at?: string | null
          status?: Database["public"]["Enums"]["payment_status"] | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount_expected?: number
          amount_paid?: number | null
          boleto_barcode?: string | null
          boleto_url?: string | null
          created_at?: string
          debt_id?: string | null
          due_date?: string
          gateway_reference?: string | null
          id?: string
          installment_number?: number
          negotiation_id?: string
          paid_at?: string | null
          payment_method?: string | null
          reconciled?: boolean | null
          reconciled_at?: string | null
          status?: Database["public"]["Enums"]["payment_status"] | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_negotiation_id_fkey"
            columns: ["negotiation_id"]
            isOneToOne: false
            referencedRelation: "negotiations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_assignments: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          portfolio_id: string
          removed_at: string | null
          role_in_portfolio: string | null
          tenant_id: string
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          portfolio_id: string
          removed_at?: string | null
          role_in_portfolio?: string | null
          tenant_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          portfolio_id?: string
          removed_at?: string | null
          role_in_portfolio?: string | null
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_assignments_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portfolio_assignments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_imports: {
        Row: {
          column_mapping: Json | null
          created_at: string
          error_log: Json | null
          error_rows: number | null
          file_name: string
          file_url: string | null
          id: string
          imported_by: string | null
          portfolio_id: string | null
          processed_rows: number | null
          status: Database["public"]["Enums"]["import_status"] | null
          tenant_id: string
          total_rows: number | null
          updated_at: string
        }
        Insert: {
          column_mapping?: Json | null
          created_at?: string
          error_log?: Json | null
          error_rows?: number | null
          file_name: string
          file_url?: string | null
          id?: string
          imported_by?: string | null
          portfolio_id?: string | null
          processed_rows?: number | null
          status?: Database["public"]["Enums"]["import_status"] | null
          tenant_id: string
          total_rows?: number | null
          updated_at?: string
        }
        Update: {
          column_mapping?: Json | null
          created_at?: string
          error_log?: Json | null
          error_rows?: number | null
          file_name?: string
          file_url?: string | null
          id?: string
          imported_by?: string | null
          portfolio_id?: string | null
          processed_rows?: number | null
          status?: Database["public"]["Enums"]["import_status"] | null
          tenant_id?: string
          total_rows?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_imports_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portfolio_imports_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolios: {
        Row: {
          created_at: string
          creditor_document: string | null
          creditor_name: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          id: string
          name: string
          status: string | null
          tenant_id: string
          total_amount: number | null
          total_debtors: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          creditor_document?: string | null
          creditor_name?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          name: string
          status?: string | null
          tenant_id: string
          total_amount?: number | null
          total_debtors?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          creditor_document?: string | null
          creditor_name?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          name?: string
          status?: string | null
          tenant_id?: string
          total_amount?: number | null
          total_debtors?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolios_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      productivity_goals: {
        Row: {
          applies_to: string
          company_id: string
          created_at: string
          created_by: string
          goal_type: string
          id: string
          period: string
          target_id: string | null
          target_value: number
          valid_from: string
          valid_until: string | null
        }
        Insert: {
          applies_to: string
          company_id: string
          created_at?: string
          created_by: string
          goal_type: string
          id?: string
          period: string
          target_id?: string | null
          target_value: number
          valid_from: string
          valid_until?: string | null
        }
        Update: {
          applies_to?: string
          company_id?: string
          created_at?: string
          created_by?: string
          goal_type?: string
          id?: string
          period?: string
          target_id?: string | null
          target_value?: number
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      productivity_snapshots: {
        Row: {
          agreements_closed: number
          cases_processed: number
          company_id: string
          contacts_made: number
          created_at: string
          id: string
          operator_id: string | null
          promises_registered: number
          proposals_sent: number
          sla_compliance_rate: number
          snapshot_date: string
          value_recovered: number
          wallet_id: string | null
        }
        Insert: {
          agreements_closed?: number
          cases_processed?: number
          company_id: string
          contacts_made?: number
          created_at?: string
          id?: string
          operator_id?: string | null
          promises_registered?: number
          proposals_sent?: number
          sla_compliance_rate?: number
          snapshot_date: string
          value_recovered?: number
          wallet_id?: string | null
        }
        Update: {
          agreements_closed?: number
          cases_processed?: number
          company_id?: string
          contacts_made?: number
          created_at?: string
          id?: string
          operator_id?: string | null
          promises_registered?: number
          proposals_sent?: number
          sla_compliance_rate?: number
          snapshot_date?: string
          value_recovered?: number
          wallet_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          current_active_cases: number | null
          full_name: string | null
          id: string
          is_active: boolean | null
          last_active_at: string | null
          last_login_at: string | null
          max_active_cases: number | null
          overload_threshold_percent: number | null
          phone: string | null
          suspended_at: string | null
          suspended_by: string | null
          suspension_reason: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          current_active_cases?: number | null
          full_name?: string | null
          id?: string
          is_active?: boolean | null
          last_active_at?: string | null
          last_login_at?: string | null
          max_active_cases?: number | null
          overload_threshold_percent?: number | null
          phone?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          current_active_cases?: number | null
          full_name?: string | null
          id?: string
          is_active?: boolean | null
          last_active_at?: string | null
          last_login_at?: string | null
          max_active_cases?: number | null
          overload_threshold_percent?: number | null
          phone?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspension_reason?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      proposals: {
        Row: {
          amount_already_paid: number | null
          approval_notes: string | null
          approval_status:
            | Database["public"]["Enums"]["proposal_approval_status"]
            | null
          approved_approval_id: string | null
          approved_at: string | null
          approved_by: string | null
          base_value_for_renegotiation: number | null
          case_id: string
          created_at: string
          created_by: string | null
          debtor_response: string | null
          deleted_at: string | null
          deleted_by: string | null
          discount_percent: number | null
          entry_due_date: string | null
          entry_value: number | null
          exceptional_justification: string | null
          first_installment_date: string | null
          id: string
          installment_interval_days: number | null
          installment_value: number | null
          installments: number | null
          is_exceptional: boolean | null
          modality: Database["public"]["Enums"]["payment_modality"]
          original_value: number
          proposal_number: number
          proposed_value: number
          renegotiation_of_agreement_id: string | null
          responded_at: string | null
          sent_at: string | null
          sent_via: Database["public"]["Enums"]["proposal_sent_via"] | null
          status: Database["public"]["Enums"]["proposal_detail_status"]
          tenant_id: string
          trail_id: string
          valid_until: string
        }
        Insert: {
          amount_already_paid?: number | null
          approval_notes?: string | null
          approval_status?:
            | Database["public"]["Enums"]["proposal_approval_status"]
            | null
          approved_approval_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          base_value_for_renegotiation?: number | null
          case_id: string
          created_at?: string
          created_by?: string | null
          debtor_response?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          discount_percent?: number | null
          entry_due_date?: string | null
          entry_value?: number | null
          exceptional_justification?: string | null
          first_installment_date?: string | null
          id?: string
          installment_interval_days?: number | null
          installment_value?: number | null
          installments?: number | null
          is_exceptional?: boolean | null
          modality?: Database["public"]["Enums"]["payment_modality"]
          original_value: number
          proposal_number?: number
          proposed_value: number
          renegotiation_of_agreement_id?: string | null
          responded_at?: string | null
          sent_at?: string | null
          sent_via?: Database["public"]["Enums"]["proposal_sent_via"] | null
          status?: Database["public"]["Enums"]["proposal_detail_status"]
          tenant_id: string
          trail_id: string
          valid_until: string
        }
        Update: {
          amount_already_paid?: number | null
          approval_notes?: string | null
          approval_status?:
            | Database["public"]["Enums"]["proposal_approval_status"]
            | null
          approved_approval_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          base_value_for_renegotiation?: number | null
          case_id?: string
          created_at?: string
          created_by?: string | null
          debtor_response?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          discount_percent?: number | null
          entry_due_date?: string | null
          entry_value?: number | null
          exceptional_justification?: string | null
          first_installment_date?: string | null
          id?: string
          installment_interval_days?: number | null
          installment_value?: number | null
          installments?: number | null
          is_exceptional?: boolean | null
          modality?: Database["public"]["Enums"]["payment_modality"]
          original_value?: number
          proposal_number?: number
          proposed_value?: number
          renegotiation_of_agreement_id?: string | null
          responded_at?: string | null
          sent_at?: string | null
          sent_via?: Database["public"]["Enums"]["proposal_sent_via"] | null
          status?: Database["public"]["Enums"]["proposal_detail_status"]
          tenant_id?: string
          trail_id?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposals_approved_approval_id_fkey"
            columns: ["approved_approval_id"]
            isOneToOne: false
            referencedRelation: "approval_requests_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_renegotiation_of_agreement_id_fkey"
            columns: ["renegotiation_of_agreement_id"]
            isOneToOne: false
            referencedRelation: "negotiation_agreements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_trail_id_fkey"
            columns: ["trail_id"]
            isOneToOne: false
            referencedRelation: "negotiation_trails"
            referencedColumns: ["id"]
          },
        ]
      }
      protest_configs: {
        Row: {
          active: boolean
          approval_min_role: string
          auto_cancel_after_payment: boolean
          auto_protest_after_days: number
          id: string
          min_debt_value_for_protest: number
          provider: string
          requires_approval: boolean
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          approval_min_role?: string
          auto_cancel_after_payment?: boolean
          auto_protest_after_days?: number
          id?: string
          min_debt_value_for_protest?: number
          provider?: string
          requires_approval?: boolean
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          approval_min_role?: string
          auto_cancel_after_payment?: boolean
          auto_protest_after_days?: number
          id?: string
          min_debt_value_for_protest?: number
          provider?: string
          requires_approval?: boolean
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "protest_configs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      protest_records: {
        Row: {
          activated_at: string | null
          approval_request_id: string | null
          approved_at: string | null
          approved_by: string | null
          cancellation_costs: number | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cartorio_city: string | null
          cartorio_name: string | null
          cartorio_protocol: string | null
          cartorio_state: string | null
          case_id: string
          created_at: string
          created_by: string
          debt_due_date: string
          debt_id: string
          debt_value: number
          debtor_id: string
          failed_at: string | null
          failure_reason: string | null
          id: string
          intimation_date: string | null
          payment_received_at: string | null
          payment_window_deadline: string | null
          protest_number: string
          provider: string
          provider_reference_id: string | null
          provider_response: Json | null
          provider_submission_payload: Json | null
          status: string
          submitted_at: string | null
          tenant_id: string
          updated_at: string
          wallet_id: string | null
        }
        Insert: {
          activated_at?: string | null
          approval_request_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cancellation_costs?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cartorio_city?: string | null
          cartorio_name?: string | null
          cartorio_protocol?: string | null
          cartorio_state?: string | null
          case_id: string
          created_at?: string
          created_by: string
          debt_due_date: string
          debt_id: string
          debt_value: number
          debtor_id: string
          failed_at?: string | null
          failure_reason?: string | null
          id?: string
          intimation_date?: string | null
          payment_received_at?: string | null
          payment_window_deadline?: string | null
          protest_number: string
          provider: string
          provider_reference_id?: string | null
          provider_response?: Json | null
          provider_submission_payload?: Json | null
          status?: string
          submitted_at?: string | null
          tenant_id: string
          updated_at?: string
          wallet_id?: string | null
        }
        Update: {
          activated_at?: string | null
          approval_request_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          cancellation_costs?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cartorio_city?: string | null
          cartorio_name?: string | null
          cartorio_protocol?: string | null
          cartorio_state?: string | null
          case_id?: string
          created_at?: string
          created_by?: string
          debt_due_date?: string
          debt_id?: string
          debt_value?: number
          debtor_id?: string
          failed_at?: string | null
          failure_reason?: string | null
          id?: string
          intimation_date?: string | null
          payment_received_at?: string | null
          payment_window_deadline?: string | null
          protest_number?: string
          provider?: string
          provider_reference_id?: string | null
          provider_response?: Json | null
          provider_submission_payload?: Json | null
          status?: string
          submitted_at?: string | null
          tenant_id?: string
          updated_at?: string
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "protest_records_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protest_records_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protest_records_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_buckets: {
        Row: {
          bucket_key: string
          created_at: string
          expires_at: string
          id: string
          request_count: number
          window_start: string
        }
        Insert: {
          bucket_key: string
          created_at?: string
          expires_at: string
          id?: string
          request_count?: number
          window_start?: string
        }
        Update: {
          bucket_key?: string
          created_at?: string
          expires_at?: string
          id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      report_exports: {
        Row: {
          created_at: string
          download_count: number | null
          file_expires_at: string
          file_path: string
          generated_by: string
          id: string
          parameters: Json
          report_type: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          download_count?: number | null
          file_expires_at: string
          file_path: string
          generated_by: string
          id?: string
          parameters?: Json
          report_type: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          download_count?: number | null
          file_expires_at?: string
          file_path?: string
          generated_by?: string
          id?: string
          parameters?: Json
          report_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_exports_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rule_executions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          block_reason: string | null
          cancellation_reason: string | null
          cancelled_by: string | null
          case_id: string
          content_sent: string | null
          created_at: string
          delivery_status: Database["public"]["Enums"]["delivery_status"] | null
          eligibility_snapshot: Json | null
          executed_at: string | null
          guardrails_snapshot: Json | null
          id: string
          resulting_interaction_id: string | null
          rule_id: string
          scheduled_for: string
          status: Database["public"]["Enums"]["rule_execution_status"]
          step_id: string
          tenant_id: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          block_reason?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          case_id: string
          content_sent?: string | null
          created_at?: string
          delivery_status?:
            | Database["public"]["Enums"]["delivery_status"]
            | null
          eligibility_snapshot?: Json | null
          executed_at?: string | null
          guardrails_snapshot?: Json | null
          id?: string
          resulting_interaction_id?: string | null
          rule_id: string
          scheduled_for: string
          status?: Database["public"]["Enums"]["rule_execution_status"]
          step_id: string
          tenant_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          block_reason?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          case_id?: string
          content_sent?: string | null
          created_at?: string
          delivery_status?:
            | Database["public"]["Enums"]["delivery_status"]
            | null
          eligibility_snapshot?: Json | null
          executed_at?: string | null
          guardrails_snapshot?: Json | null
          id?: string
          resulting_interaction_id?: string | null
          rule_id?: string
          scheduled_for?: string
          status?: Database["public"]["Enums"]["rule_execution_status"]
          step_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rule_executions_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_resulting_interaction_id_fkey"
            columns: ["resulting_interaction_id"]
            isOneToOne: false
            referencedRelation: "case_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "collection_rule_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_executions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rule_simulation_results: {
        Row: {
          case_id: string
          created_at: string
          id: string
          rule_id: string
          simulated_by: string | null
          simulation_output: Json | null
          tenant_id: string
        }
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          rule_id: string
          simulated_by?: string | null
          simulation_output?: Json | null
          tenant_id: string
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          rule_id?: string
          simulated_by?: string | null
          simulation_output?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rule_simulation_results_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_simulation_results_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_simulation_results_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_plans: {
        Row: {
          active: boolean | null
          ai_sessions_per_month: number | null
          api_access: boolean | null
          commission_module: boolean | null
          created_at: string
          id: string
          max_active_cases: number | null
          max_imports_per_month: number | null
          max_operators: number | null
          max_wallets: number | null
          name: string
          portal_self_service: boolean | null
          price_annual: number | null
          price_monthly: number | null
          sla_module: boolean | null
        }
        Insert: {
          active?: boolean | null
          ai_sessions_per_month?: number | null
          api_access?: boolean | null
          commission_module?: boolean | null
          created_at?: string
          id?: string
          max_active_cases?: number | null
          max_imports_per_month?: number | null
          max_operators?: number | null
          max_wallets?: number | null
          name: string
          portal_self_service?: boolean | null
          price_annual?: number | null
          price_monthly?: number | null
          sla_module?: boolean | null
        }
        Update: {
          active?: boolean | null
          ai_sessions_per_month?: number | null
          api_access?: boolean | null
          commission_module?: boolean | null
          created_at?: string
          id?: string
          max_active_cases?: number | null
          max_imports_per_month?: number | null
          max_operators?: number | null
          max_wallets?: number | null
          name?: string
          portal_self_service?: boolean | null
          price_annual?: number | null
          price_monthly?: number | null
          sla_module?: boolean | null
        }
        Relationships: []
      }
      scheduled_messages: {
        Row: {
          case_id: string
          channel: Database["public"]["Enums"]["interaction_channel"]
          content: string
          created_at: string
          created_by: string | null
          id: string
          scheduled_for: string
          sent_at: string | null
          status: Database["public"]["Enums"]["scheduled_message_status"]
          tenant_id: string
        }
        Insert: {
          case_id: string
          channel?: Database["public"]["Enums"]["interaction_channel"]
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          scheduled_for: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["scheduled_message_status"]
          tenant_id: string
        }
        Update: {
          case_id?: string
          channel?: Database["public"]["Enums"]["interaction_channel"]
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          scheduled_for?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["scheduled_message_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_messages_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      signed_agreements: {
        Row: {
          assinado_em: string | null
          atualizado_em: string | null
          cancelado_em: string | null
          caso_id: string
          conteudo_gerado_html: string | null
          conteudo_pdf_assinado_url: string | null
          conteudo_pdf_url: string | null
          criado_em: string
          dados_preenchidos: Json | null
          devedor_id: string
          enviado_em: string | null
          id: string
          motivo_rejeicao: string | null
          reminder_count: number
          revisado_em: string | null
          revisado_por: string | null
          status: string
          template_id: string | null
          tenant_id: string
          visto_pelo_gestor: boolean
          zapsign_doc_token: string | null
          zapsign_link_devedor: string | null
          zapsign_link_empresa: string | null
        }
        Insert: {
          assinado_em?: string | null
          atualizado_em?: string | null
          cancelado_em?: string | null
          caso_id: string
          conteudo_gerado_html?: string | null
          conteudo_pdf_assinado_url?: string | null
          conteudo_pdf_url?: string | null
          criado_em?: string
          dados_preenchidos?: Json | null
          devedor_id: string
          enviado_em?: string | null
          id?: string
          motivo_rejeicao?: string | null
          reminder_count?: number
          revisado_em?: string | null
          revisado_por?: string | null
          status?: string
          template_id?: string | null
          tenant_id: string
          visto_pelo_gestor?: boolean
          zapsign_doc_token?: string | null
          zapsign_link_devedor?: string | null
          zapsign_link_empresa?: string | null
        }
        Update: {
          assinado_em?: string | null
          atualizado_em?: string | null
          cancelado_em?: string | null
          caso_id?: string
          conteudo_gerado_html?: string | null
          conteudo_pdf_assinado_url?: string | null
          conteudo_pdf_url?: string | null
          criado_em?: string
          dados_preenchidos?: Json | null
          devedor_id?: string
          enviado_em?: string | null
          id?: string
          motivo_rejeicao?: string | null
          reminder_count?: number
          revisado_em?: string | null
          revisado_por?: string | null
          status?: string
          template_id?: string | null
          tenant_id?: string
          visto_pelo_gestor?: boolean
          zapsign_doc_token?: string | null
          zapsign_link_devedor?: string | null
          zapsign_link_empresa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "signed_agreements_caso_id_fkey"
            columns: ["caso_id"]
            isOneToOne: false
            referencedRelation: "collection_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signed_agreements_devedor_id_fkey"
            columns: ["devedor_id"]
            isOneToOne: false
            referencedRelation: "debtors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signed_agreements_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signed_agreements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sla_configs: {
        Row: {
          active: boolean
          agreement_confirmation_hours: number
          created_at: string
          created_by: string
          first_contact_hours: number
          handoff_response_hours: number
          id: string
          max_days_without_contact: number
          min_weekly_attempts: number
          promise_follow_up_hours: number
          sla_owner_id: string | null
          updated_at: string
          wallet_id: string
        }
        Insert: {
          active?: boolean
          agreement_confirmation_hours?: number
          created_at?: string
          created_by: string
          first_contact_hours?: number
          handoff_response_hours?: number
          id?: string
          max_days_without_contact?: number
          min_weekly_attempts?: number
          promise_follow_up_hours?: number
          sla_owner_id?: string | null
          updated_at?: string
          wallet_id: string
        }
        Update: {
          active?: boolean
          agreement_confirmation_hours?: number
          created_at?: string
          created_by?: string
          first_contact_hours?: number
          handoff_response_hours?: number
          id?: string
          max_days_without_contact?: number
          min_weekly_attempts?: number
          promise_follow_up_hours?: number
          sla_owner_id?: string | null
          updated_at?: string
          wallet_id?: string
        }
        Relationships: []
      }
      sla_violations: {
        Row: {
          case_id: string
          created_at: string
          expected_by: string
          hours_overdue: number | null
          id: string
          notified_manager: boolean
          notified_supervisor: boolean
          resolution_notes: string | null
          resolved: boolean
          resolved_at: string | null
          sla_config_id: string
          tenant_id: string | null
          violated_at: string
          violation_type: string
          wallet_id: string
        }
        Insert: {
          case_id: string
          created_at?: string
          expected_by: string
          hours_overdue?: number | null
          id?: string
          notified_manager?: boolean
          notified_supervisor?: boolean
          resolution_notes?: string | null
          resolved?: boolean
          resolved_at?: string | null
          sla_config_id: string
          tenant_id?: string | null
          violated_at: string
          violation_type: string
          wallet_id: string
        }
        Update: {
          case_id?: string
          created_at?: string
          expected_by?: string
          hours_overdue?: number | null
          id?: string
          notified_manager?: boolean
          notified_supervisor?: boolean
          resolution_notes?: string | null
          resolved?: boolean
          resolved_at?: string | null
          sla_config_id?: string
          tenant_id?: string | null
          violated_at?: string
          violation_type?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sla_violations_sla_config_id_fkey"
            columns: ["sla_config_id"]
            isOneToOne: false
            referencedRelation: "sla_configs"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_negotiation_sync_rules: {
        Row: {
          created_at: string
          id: string
          requires_approval: boolean | null
          target_case_stage: string
          tenant_id: string | null
          trail_event: string
        }
        Insert: {
          created_at?: string
          id?: string
          requires_approval?: boolean | null
          target_case_stage: string
          tenant_id?: string | null
          trail_event: string
        }
        Update: {
          created_at?: string
          id?: string
          requires_approval?: boolean | null
          target_case_stage?: string
          tenant_id?: string | null
          trail_event?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_negotiation_sync_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          role_in_team: string | null
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role_in_team?: string | null
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role_in_team?: string | null
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_payment_config: {
        Row: {
          ambiente: string
          api_key_encrypted: string | null
          ativo: boolean
          atualizado_em: string | null
          criado_em: string
          gateway: string
          id: string
          tenant_id: string
          webhook_secret: string | null
        }
        Insert: {
          ambiente?: string
          api_key_encrypted?: string | null
          ativo?: boolean
          atualizado_em?: string | null
          criado_em?: string
          gateway?: string
          id?: string
          tenant_id: string
          webhook_secret?: string | null
        }
        Update: {
          ambiente?: string
          api_key_encrypted?: string | null
          ativo?: boolean
          atualizado_em?: string | null
          criado_em?: string
          gateway?: string
          id?: string
          tenant_id?: string
          webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_payment_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_settings: {
        Row: {
          agreement_breach_days: number | null
          ai_auto_escalate_after: number | null
          ai_can_accept_counter: boolean | null
          ai_can_propose: boolean | null
          ai_can_respond: boolean | null
          ai_max_discount_percent: number | null
          block_sundays_holidays: boolean | null
          collection_end_hour: string | null
          collection_start_hour: string | null
          created_at: string
          default_prescription_years: number | null
          enabled_channels: Database["public"]["Enums"]["channel_type"][] | null
          id: string
          max_contacts_per_day: number | null
          max_discount_without_approval: number | null
          max_installments_without_approval: number | null
          min_contact_interval_hours: number | null
          min_debt_for_active_collection: number | null
          proposal_expiration_hours: number | null
          saturday_end_hour: string | null
          saturday_start_hour: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          agreement_breach_days?: number | null
          ai_auto_escalate_after?: number | null
          ai_can_accept_counter?: boolean | null
          ai_can_propose?: boolean | null
          ai_can_respond?: boolean | null
          ai_max_discount_percent?: number | null
          block_sundays_holidays?: boolean | null
          collection_end_hour?: string | null
          collection_start_hour?: string | null
          created_at?: string
          default_prescription_years?: number | null
          enabled_channels?:
            | Database["public"]["Enums"]["channel_type"][]
            | null
          id?: string
          max_contacts_per_day?: number | null
          max_discount_without_approval?: number | null
          max_installments_without_approval?: number | null
          min_contact_interval_hours?: number | null
          min_debt_for_active_collection?: number | null
          proposal_expiration_hours?: number | null
          saturday_end_hour?: string | null
          saturday_start_hour?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          agreement_breach_days?: number | null
          ai_auto_escalate_after?: number | null
          ai_can_accept_counter?: boolean | null
          ai_can_propose?: boolean | null
          ai_can_respond?: boolean | null
          ai_max_discount_percent?: number | null
          block_sundays_holidays?: boolean | null
          collection_end_hour?: string | null
          collection_start_hour?: string | null
          created_at?: string
          default_prescription_years?: number | null
          enabled_channels?:
            | Database["public"]["Enums"]["channel_type"][]
            | null
          id?: string
          max_contacts_per_day?: number | null
          max_discount_without_approval?: number | null
          max_installments_without_approval?: number | null
          min_contact_interval_hours?: number | null
          min_debt_for_active_collection?: number | null
          proposal_expiration_hours?: number | null
          saturday_end_hour?: string | null
          saturday_start_hour?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_zapsign_config: {
        Row: {
          ativo: boolean
          atualizado_em: string | null
          criado_em: string
          email_empresa: string | null
          id: string
          nome_empresa: string | null
          tenant_id: string
          token_encrypted: string | null
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string | null
          criado_em?: string
          email_empresa?: string | null
          id?: string
          nome_empresa?: string | null
          tenant_id: string
          token_encrypted?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string | null
          criado_em?: string
          email_empresa?: string | null
          id?: string
          nome_empresa?: string | null
          tenant_id?: string
          token_encrypted?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_zapsign_config_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          cnpj: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          logo_url: string | null
          name: string
          phone: string | null
          settings: Json | null
          status: string | null
          updated_at: string
        }
        Insert: {
          cnpj?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          logo_url?: string | null
          name: string
          phone?: string | null
          settings?: Json | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          cnpj?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          phone?: string | null
          settings?: Json | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      usage_metrics: {
        Row: {
          active_cases_count: number | null
          ai_sessions_this_month: number | null
          company_id: string
          created_at: string
          id: string
          imports_this_month: number | null
          metric_date: string
          operators_count: number | null
          wallets_count: number | null
        }
        Insert: {
          active_cases_count?: number | null
          ai_sessions_this_month?: number | null
          company_id: string
          created_at?: string
          id?: string
          imports_this_month?: number | null
          metric_date: string
          operators_count?: number | null
          wallets_count?: number | null
        }
        Update: {
          active_cases_count?: number | null
          ai_sessions_this_month?: number | null
          company_id?: string
          created_at?: string
          id?: string
          imports_this_month?: number | null
          metric_date?: string
          operators_count?: number | null
          wallets_count?: number | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          adapter: string
          event_type: string
          hmac_valid: boolean
          id: string
          integration_type: string
          processed: boolean
          processed_at: string | null
          processing_error: string | null
          processing_result: Json | null
          raw_payload: Json
          received_at: string
          source_ip: string | null
          tenant_id: string | null
        }
        Insert: {
          adapter: string
          event_type: string
          hmac_valid: boolean
          id?: string
          integration_type: string
          processed?: boolean
          processed_at?: string | null
          processing_error?: string | null
          processing_result?: Json | null
          raw_payload: Json
          received_at?: string
          source_ip?: string | null
          tenant_id?: string | null
        }
        Update: {
          adapter?: string
          event_type?: string
          hmac_valid?: boolean
          id?: string
          integration_type?: string
          processed?: boolean
          processed_at?: string | null
          processing_error?: string | null
          processing_result?: Json | null
          raw_payload?: Json
          received_at?: string
          source_ip?: string | null
          tenant_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      decrypt_api_key: { Args: { encrypted_key: string }; Returns: string }
      decrypt_api_key_with_key: {
        Args: { decryption_key: string; encrypted_key: string }
        Returns: string
      }
      encrypt_api_key: { Args: { plain_key: string }; Returns: string }
      encrypt_api_key_with_key: {
        Args: { encryption_key: string; plain_key: string }
        Returns: string
      }
      generate_approval_number: {
        Args: { p_tenant_id: string }
        Returns: string
      }
      generate_boleto_number: { Args: { p_tenant_id: string }; Returns: string }
      generate_integration_log_number: {
        Args: { p_tenant_id: string }
        Returns: string
      }
      generate_log_number: { Args: { p_tenant_id: string }; Returns: string }
      generate_negativation_number: {
        Args: { p_tenant_id: string }
        Returns: string
      }
      generate_protest_number: {
        Args: { p_tenant_id: string }
        Returns: string
      }
      get_aging_analysis: { Args: { p_tenant_id: string }; Returns: Json }
      get_boletos_due_today: { Args: { p_tenant_id: string }; Returns: Json }
      get_executive_summary: {
        Args: { p_date_from?: string; p_date_to?: string; p_tenant_id: string }
        Returns: Json
      }
      get_operational_alerts: { Args: { p_tenant_id: string }; Returns: Json }
      get_promises_due_today: { Args: { p_tenant_id: string }; Returns: Json }
      get_recovery_funnel: { Args: { p_tenant_id: string }; Returns: Json }
      get_user_tenant_id: { Args: { _user_id: string }; Returns: string }
      get_wallet_productivity: { Args: { p_tenant_id: string }; Returns: Json }
      execute_delete_client_portfolio: {
        Args: { p_portfolio_id: string }
        Returns: Json
      }
      has_portfolio_access: {
        Args: { _portfolio_id: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      mask_cpf: { Args: { cpf: string; user_role: string }; Returns: string }
      mask_phone: {
        Args: { phone: string; user_role: string }
        Returns: string
      }
      preview_delete_client_portfolio: {
        Args: { p_portfolio_id: string }
        Returns: Json
      }
    }
    Enums: {
      agent_personality: "formal" | "cordial_formal" | "cordial"
      agent_status: "active" | "paused" | "staging"
      agent_type: "ai" | "human"
      aging_bucket: "0-30" | "31-60" | "61-90" | "91-180" | "181-360" | "360+"
      agreement_detail_status: "active" | "completed" | "broken" | "cancelled"
      agreement_status_type: "active" | "completed" | "broken" | "cancelled"
      ai_intent:
        | "aceite"
        | "recusa"
        | "duvida"
        | "agressividade"
        | "silencio"
        | "contestacao"
        | "promessa"
      ai_sentiment:
        | "positive"
        | "neutral"
        | "negative"
        | "hostile"
        | "distressed"
      ai_session_channel: "whatsapp" | "email" | "sms" | "test"
      ai_session_status: "active" | "completed" | "handed_off" | "failed"
      app_role:
        | "super_admin"
        | "tenant_admin"
        | "supervisor"
        | "operator"
        | "auditor"
        | "readonly"
      approval_decision: "approved" | "refused" | "adjustment_requested"
      approval_event_type:
        | "created"
        | "assigned"
        | "decision_approved"
        | "decision_refused"
        | "adjustment_requested"
        | "resubmitted"
        | "cancelled"
        | "expired"
        | "reminder_sent"
        | "executed"
        | "execution_failed"
      approval_expiry_action:
        | "cancel_action"
        | "escalate_to_admin"
        | "auto_refuse"
      approval_performer_type: "human" | "system"
      approval_priority: "low" | "medium" | "high" | "urgent"
      approval_risk_level: "low" | "medium" | "high" | "critical"
      approval_status: "pending" | "approved" | "rejected"
      approval_v2_status:
        | "pending"
        | "approved"
        | "refused"
        | "adjustment_requested"
        | "resubmitted"
        | "expired"
        | "cancelled"
        | "executed"
      audit_actor_type: "human" | "ai" | "system"
      audit_criticality: "low" | "medium" | "high" | "critical"
      audit_source:
        | "web_app"
        | "mobile_app"
        | "api"
        | "edge_function"
        | "cron_job"
        | "webhook"
        | "import_pipeline"
      block_channel: "all" | "whatsapp" | "email" | "sms" | "call_trigger"
      block_target_type: "case" | "debtor"
      boleto_alert_channel: "whatsapp" | "email" | "sms" | "all"
      boleto_context_type:
        | "agreement_installment"
        | "agreement_entry"
        | "payment_promise"
        | "upfront_proposal"
        | "debt_direct"
      boleto_event_type:
        | "created"
        | "issued"
        | "sent"
        | "viewed"
        | "paid"
        | "partially_paid"
        | "overdue_detected"
        | "cancelled"
        | "replaced"
        | "reissued"
        | "alert_sent"
        | "collection_reentry_triggered"
        | "integration_attempted"
        | "integration_succeeded"
        | "integration_failed"
        | "payment_confirmed_manually"
        | "payment_reversed"
      boleto_integration_status: "not_sent" | "pending" | "success" | "failed"
      boleto_paid_channel:
        | "boleto"
        | "pix"
        | "bank_transfer"
        | "cash"
        | "card"
        | "other"
      boleto_performer_type: "human" | "system" | "integration"
      boleto_status: "generated" | "paid" | "expired" | "cancelled"
      boleto_v2_status:
        | "draft"
        | "issued"
        | "sent"
        | "viewed"
        | "paid"
        | "partially_paid"
        | "overdue"
        | "cancelled"
        | "replaced"
        | "reissued"
      case_approval_type:
        | "discount_above_limit"
        | "non_standard_agreement"
        | "forced_closure"
      case_document_type:
        | "contract"
        | "notification"
        | "receipt"
        | "power_of_attorney"
        | "other"
      case_stage:
        | "novo"
        | "contato_inicial"
        | "em_negociacao"
        | "proposta_enviada"
        | "acordo"
        | "pagamento"
        | "inadimplente"
        | "encerrado"
        | "juridico"
        | "imported"
        | "em_validacao_cadastral"
        | "pronto_para_contato"
        | "primeira_tentativa"
        | "contato_estabelecido"
        | "promessa_de_pagamento"
        | "aguardando_pagamento"
        | "pago_parcial"
        | "pago_total"
        | "quebra_de_acordo"
        | "sem_resposta"
        | "contato_invalido"
        | "recusa_de_reconhecimento"
        | "contestacao"
        | "escalado_humano"
        | "escalado_supervisor"
        | "encerrado_sem_recuperacao"
        | "encerrado_com_recuperacao"
      case_task_status: "open" | "done" | "overdue"
      channel_type:
        | "whatsapp"
        | "email"
        | "phone"
        | "sms"
        | "letter"
        | "in_person"
        | "other"
      collection_rule_status: "draft" | "active" | "paused" | "archived"
      conflict_decision_type:
        | "update_existing"
        | "create_new_case"
        | "ignore"
        | "manual_merge"
      contact_direction: "inbound" | "outbound"
      contact_result_type:
        | "answered"
        | "no_answer"
        | "voicemail"
        | "invalid_number"
        | "refused"
        | "other"
      content_type:
        | "text"
        | "audio"
        | "document"
        | "image"
        | "boleto"
        | "approval"
        | "system_event"
      counter_proposal_status:
        | "pending_analysis"
        | "accepted"
        | "refused"
        | "expired"
      data_quality_flag: "high" | "medium" | "low"
      debt_status:
        | "aberta"
        | "em_negociacao"
        | "acordo_firmado"
        | "paga"
        | "prescrita"
        | "judicial"
        | "cancelada"
      debtor_response:
        | "accepted"
        | "refused"
        | "counter_proposed"
        | "no_response"
        | "unclear"
      delivery_status: "sent" | "delivered" | "failed" | "pending"
      doc_event_type:
        | "generated"
        | "submitted_for_approval"
        | "approved"
        | "refused"
        | "sent"
        | "viewed_by_debtor"
        | "signed"
        | "closed"
        | "superseded"
        | "downloaded"
      doc_performer_type: "human" | "system"
      doc_send_channel: "whatsapp" | "email" | "sms" | "in_person" | "download"
      doc_template_status: "active" | "inactive" | "draft"
      document_type: "acordo" | "confissao_divida" | "notificacao_extrajudicial"
      duplication_status_type:
        | "new"
        | "exact_duplicate"
        | "possible_duplicate"
        | "conflict"
      emitter_type: "human" | "ai" | "system"
      generated_doc_status:
        | "draft"
        | "pending_approval"
        | "approved"
        | "sent"
        | "signed"
        | "closed"
        | "refused"
        | "superseded"
      human_handoff_status:
        | "waiting"
        | "in_progress"
        | "resolved"
        | "returned_to_ai"
      import_batch_status:
        | "pending"
        | "processing"
        | "partially_done"
        | "done"
        | "cancelled"
        | "error"
      import_status: "pending" | "processing" | "completed" | "failed"
      import_strategy_type:
        | "create_new"
        | "update_debtor"
        | "consolidate_debt"
        | "mark_conflict"
        | "ignore_duplicate"
        | "skipped"
      installment_detail_status:
        | "open"
        | "paid"
        | "overdue"
        | "cancelled"
        | "renegotiated"
      installment_status:
        | "open"
        | "paid"
        | "overdue"
        | "cancelled"
        | "renegotiated"
      integration_error_category:
        | "network"
        | "auth"
        | "rate_limit"
        | "validation"
        | "provider_error"
        | "timeout"
        | "unknown"
      integration_log_status:
        | "success"
        | "failed"
        | "timeout"
        | "circuit_open"
        | "retrying"
      integration_status: "active" | "inactive" | "circuit_open" | "error"
      integration_trigger_type: "human" | "system" | "ai" | "cron"
      integration_type:
        | "messaging_whatsapp"
        | "messaging_email"
        | "telephony"
        | "data_enrichment"
        | "boleto_generation"
        | "electronic_signature"
      interaction_channel:
        | "whatsapp"
        | "email"
        | "call"
        | "internal_note"
        | "automated_action"
        | "system_action"
        | "approval"
        | "document_sent"
        | "boleto_sent"
      interaction_classification:
        | "contact_attempt"
        | "response"
        | "negotiation"
        | "promise"
        | "agreement"
        | "document"
        | "payment"
        | "escalation"
        | "internal"
        | "system"
      neg_event_type:
        | "trail_opened"
        | "status_changed"
        | "proposal_created"
        | "proposal_sent"
        | "proposal_accepted"
        | "proposal_refused"
        | "proposal_expired"
        | "counter_proposal_received"
        | "counter_proposal_analyzed"
        | "objection_registered"
        | "objection_resolved"
        | "promise_registered"
        | "promise_fulfilled"
        | "promise_broken"
        | "agreement_formalized"
        | "installment_paid"
        | "installment_overdue"
        | "agreement_broken"
        | "agreement_completed"
        | "collection_reopened"
        | "document_generated"
        | "alert_triggered"
        | "approval_requested"
        | "approval_granted"
        | "approval_refused"
      neg_performer_type: "human" | "system" | "ai"
      neg_trail_status:
        | "no_negotiation"
        | "in_approach"
        | "proposal_sent"
        | "counter_proposal_received"
        | "promise_registered"
        | "agreement_formalized"
        | "awaiting_payment"
        | "partially_paid"
        | "fully_paid"
        | "broken"
        | "closed"
        | "lost"
        | "renegotiating"
      negotiation_status:
        | "proposta_enviada"
        | "contraproposta"
        | "aceito"
        | "rejeitado"
        | "expirado"
        | "cancelado"
      no_response_action: "next_step" | "escalate" | "pause" | "end_rule"
      objection_type:
        | "value_disputed"
        | "debt_denied"
        | "cant_pay_now"
        | "requests_proof"
        | "legal_threat"
        | "personal_hardship"
        | "other"
      offer_type:
        | "upfront_discount"
        | "installment_plan"
        | "extended_deadline"
        | "mixed"
      operational_sentiment:
        | "positive"
        | "neutral"
        | "negative"
        | "hostile"
        | "unresponsive"
      payment_modality:
        | "upfront"
        | "installment_only"
        | "entry_plus_installments"
      payment_status: "pending" | "paid" | "overdue" | "cancelled"
      promise_action: "suspend_until_promise_date" | "pause_rule" | "none"
      promise_confirm_channel: "whatsapp" | "email" | "phone" | "in_person"
      promise_detail_status: "active" | "fulfilled" | "broken" | "cancelled"
      promise_payment_channel:
        | "boleto"
        | "pix"
        | "bank_transfer"
        | "cash"
        | "card"
        | "other"
      promise_status: "active" | "fulfilled" | "broken" | "cancelled"
      proposal_approval_status:
        | "not_required"
        | "pending"
        | "approved"
        | "refused"
      proposal_detail_status:
        | "draft"
        | "sent"
        | "accepted"
        | "refused"
        | "expired"
        | "superseded"
      proposal_sent_via: "whatsapp" | "email" | "sms" | "in_person" | "phone"
      proposal_status: "sent" | "accepted" | "refused" | "expired"
      read_status: "read" | "unread" | "not_applicable"
      response_action:
        | "pause_rule"
        | "advance_stage"
        | "notify_operator"
        | "none"
      rule_execution_status:
        | "scheduled"
        | "pending_approval"
        | "executing"
        | "executed"
        | "blocked"
        | "failed"
        | "cancelled"
        | "skipped"
      rule_step_channel:
        | "whatsapp"
        | "email"
        | "sms"
        | "call_trigger"
        | "internal_task"
      scheduled_message_status: "pending" | "sent" | "cancelled" | "failed"
      sensitivity_level: "low" | "medium" | "high"
      validation_status_type: "valid" | "alert" | "invalid"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      agent_personality: ["formal", "cordial_formal", "cordial"],
      agent_status: ["active", "paused", "staging"],
      agent_type: ["ai", "human"],
      aging_bucket: ["0-30", "31-60", "61-90", "91-180", "181-360", "360+"],
      agreement_detail_status: ["active", "completed", "broken", "cancelled"],
      agreement_status_type: ["active", "completed", "broken", "cancelled"],
      ai_intent: [
        "aceite",
        "recusa",
        "duvida",
        "agressividade",
        "silencio",
        "contestacao",
        "promessa",
      ],
      ai_sentiment: [
        "positive",
        "neutral",
        "negative",
        "hostile",
        "distressed",
      ],
      ai_session_channel: ["whatsapp", "email", "sms", "test"],
      ai_session_status: ["active", "completed", "handed_off", "failed"],
      app_role: [
        "super_admin",
        "tenant_admin",
        "supervisor",
        "operator",
        "auditor",
        "readonly",
      ],
      approval_decision: ["approved", "refused", "adjustment_requested"],
      approval_event_type: [
        "created",
        "assigned",
        "decision_approved",
        "decision_refused",
        "adjustment_requested",
        "resubmitted",
        "cancelled",
        "expired",
        "reminder_sent",
        "executed",
        "execution_failed",
      ],
      approval_expiry_action: [
        "cancel_action",
        "escalate_to_admin",
        "auto_refuse",
      ],
      approval_performer_type: ["human", "system"],
      approval_priority: ["low", "medium", "high", "urgent"],
      approval_risk_level: ["low", "medium", "high", "critical"],
      approval_status: ["pending", "approved", "rejected"],
      approval_v2_status: [
        "pending",
        "approved",
        "refused",
        "adjustment_requested",
        "resubmitted",
        "expired",
        "cancelled",
        "executed",
      ],
      audit_actor_type: ["human", "ai", "system"],
      audit_criticality: ["low", "medium", "high", "critical"],
      audit_source: [
        "web_app",
        "mobile_app",
        "api",
        "edge_function",
        "cron_job",
        "webhook",
        "import_pipeline",
      ],
      block_channel: ["all", "whatsapp", "email", "sms", "call_trigger"],
      block_target_type: ["case", "debtor"],
      boleto_alert_channel: ["whatsapp", "email", "sms", "all"],
      boleto_context_type: [
        "agreement_installment",
        "agreement_entry",
        "payment_promise",
        "upfront_proposal",
        "debt_direct",
      ],
      boleto_event_type: [
        "created",
        "issued",
        "sent",
        "viewed",
        "paid",
        "partially_paid",
        "overdue_detected",
        "cancelled",
        "replaced",
        "reissued",
        "alert_sent",
        "collection_reentry_triggered",
        "integration_attempted",
        "integration_succeeded",
        "integration_failed",
        "payment_confirmed_manually",
        "payment_reversed",
      ],
      boleto_integration_status: ["not_sent", "pending", "success", "failed"],
      boleto_paid_channel: [
        "boleto",
        "pix",
        "bank_transfer",
        "cash",
        "card",
        "other",
      ],
      boleto_performer_type: ["human", "system", "integration"],
      boleto_status: ["generated", "paid", "expired", "cancelled"],
      boleto_v2_status: [
        "draft",
        "issued",
        "sent",
        "viewed",
        "paid",
        "partially_paid",
        "overdue",
        "cancelled",
        "replaced",
        "reissued",
      ],
      case_approval_type: [
        "discount_above_limit",
        "non_standard_agreement",
        "forced_closure",
      ],
      case_document_type: [
        "contract",
        "notification",
        "receipt",
        "power_of_attorney",
        "other",
      ],
      case_stage: [
        "novo",
        "contato_inicial",
        "em_negociacao",
        "proposta_enviada",
        "acordo",
        "pagamento",
        "inadimplente",
        "encerrado",
        "juridico",
        "imported",
        "em_validacao_cadastral",
        "pronto_para_contato",
        "primeira_tentativa",
        "contato_estabelecido",
        "promessa_de_pagamento",
        "aguardando_pagamento",
        "pago_parcial",
        "pago_total",
        "quebra_de_acordo",
        "sem_resposta",
        "contato_invalido",
        "recusa_de_reconhecimento",
        "contestacao",
        "escalado_humano",
        "escalado_supervisor",
        "encerrado_sem_recuperacao",
        "encerrado_com_recuperacao",
      ],
      case_task_status: ["open", "done", "overdue"],
      channel_type: [
        "whatsapp",
        "email",
        "phone",
        "sms",
        "letter",
        "in_person",
        "other",
      ],
      collection_rule_status: ["draft", "active", "paused", "archived"],
      conflict_decision_type: [
        "update_existing",
        "create_new_case",
        "ignore",
        "manual_merge",
      ],
      contact_direction: ["inbound", "outbound"],
      contact_result_type: [
        "answered",
        "no_answer",
        "voicemail",
        "invalid_number",
        "refused",
        "other",
      ],
      content_type: [
        "text",
        "audio",
        "document",
        "image",
        "boleto",
        "approval",
        "system_event",
      ],
      counter_proposal_status: [
        "pending_analysis",
        "accepted",
        "refused",
        "expired",
      ],
      data_quality_flag: ["high", "medium", "low"],
      debt_status: [
        "aberta",
        "em_negociacao",
        "acordo_firmado",
        "paga",
        "prescrita",
        "judicial",
        "cancelada",
      ],
      debtor_response: [
        "accepted",
        "refused",
        "counter_proposed",
        "no_response",
        "unclear",
      ],
      delivery_status: ["sent", "delivered", "failed", "pending"],
      doc_event_type: [
        "generated",
        "submitted_for_approval",
        "approved",
        "refused",
        "sent",
        "viewed_by_debtor",
        "signed",
        "closed",
        "superseded",
        "downloaded",
      ],
      doc_performer_type: ["human", "system"],
      doc_send_channel: ["whatsapp", "email", "sms", "in_person", "download"],
      doc_template_status: ["active", "inactive", "draft"],
      document_type: [
        "acordo",
        "confissao_divida",
        "notificacao_extrajudicial",
      ],
      duplication_status_type: [
        "new",
        "exact_duplicate",
        "possible_duplicate",
        "conflict",
      ],
      emitter_type: ["human", "ai", "system"],
      generated_doc_status: [
        "draft",
        "pending_approval",
        "approved",
        "sent",
        "signed",
        "closed",
        "refused",
        "superseded",
      ],
      human_handoff_status: [
        "waiting",
        "in_progress",
        "resolved",
        "returned_to_ai",
      ],
      import_batch_status: [
        "pending",
        "processing",
        "partially_done",
        "done",
        "cancelled",
        "error",
      ],
      import_status: ["pending", "processing", "completed", "failed"],
      import_strategy_type: [
        "create_new",
        "update_debtor",
        "consolidate_debt",
        "mark_conflict",
        "ignore_duplicate",
        "skipped",
      ],
      installment_detail_status: [
        "open",
        "paid",
        "overdue",
        "cancelled",
        "renegotiated",
      ],
      installment_status: [
        "open",
        "paid",
        "overdue",
        "cancelled",
        "renegotiated",
      ],
      integration_error_category: [
        "network",
        "auth",
        "rate_limit",
        "validation",
        "provider_error",
        "timeout",
        "unknown",
      ],
      integration_log_status: [
        "success",
        "failed",
        "timeout",
        "circuit_open",
        "retrying",
      ],
      integration_status: ["active", "inactive", "circuit_open", "error"],
      integration_trigger_type: ["human", "system", "ai", "cron"],
      integration_type: [
        "messaging_whatsapp",
        "messaging_email",
        "telephony",
        "data_enrichment",
        "boleto_generation",
        "electronic_signature",
      ],
      interaction_channel: [
        "whatsapp",
        "email",
        "call",
        "internal_note",
        "automated_action",
        "system_action",
        "approval",
        "document_sent",
        "boleto_sent",
      ],
      interaction_classification: [
        "contact_attempt",
        "response",
        "negotiation",
        "promise",
        "agreement",
        "document",
        "payment",
        "escalation",
        "internal",
        "system",
      ],
      neg_event_type: [
        "trail_opened",
        "status_changed",
        "proposal_created",
        "proposal_sent",
        "proposal_accepted",
        "proposal_refused",
        "proposal_expired",
        "counter_proposal_received",
        "counter_proposal_analyzed",
        "objection_registered",
        "objection_resolved",
        "promise_registered",
        "promise_fulfilled",
        "promise_broken",
        "agreement_formalized",
        "installment_paid",
        "installment_overdue",
        "agreement_broken",
        "agreement_completed",
        "collection_reopened",
        "document_generated",
        "alert_triggered",
        "approval_requested",
        "approval_granted",
        "approval_refused",
      ],
      neg_performer_type: ["human", "system", "ai"],
      neg_trail_status: [
        "no_negotiation",
        "in_approach",
        "proposal_sent",
        "counter_proposal_received",
        "promise_registered",
        "agreement_formalized",
        "awaiting_payment",
        "partially_paid",
        "fully_paid",
        "broken",
        "closed",
        "lost",
        "renegotiating",
      ],
      negotiation_status: [
        "proposta_enviada",
        "contraproposta",
        "aceito",
        "rejeitado",
        "expirado",
        "cancelado",
      ],
      no_response_action: ["next_step", "escalate", "pause", "end_rule"],
      objection_type: [
        "value_disputed",
        "debt_denied",
        "cant_pay_now",
        "requests_proof",
        "legal_threat",
        "personal_hardship",
        "other",
      ],
      offer_type: [
        "upfront_discount",
        "installment_plan",
        "extended_deadline",
        "mixed",
      ],
      operational_sentiment: [
        "positive",
        "neutral",
        "negative",
        "hostile",
        "unresponsive",
      ],
      payment_modality: [
        "upfront",
        "installment_only",
        "entry_plus_installments",
      ],
      payment_status: ["pending", "paid", "overdue", "cancelled"],
      promise_action: ["suspend_until_promise_date", "pause_rule", "none"],
      promise_confirm_channel: ["whatsapp", "email", "phone", "in_person"],
      promise_detail_status: ["active", "fulfilled", "broken", "cancelled"],
      promise_payment_channel: [
        "boleto",
        "pix",
        "bank_transfer",
        "cash",
        "card",
        "other",
      ],
      promise_status: ["active", "fulfilled", "broken", "cancelled"],
      proposal_approval_status: [
        "not_required",
        "pending",
        "approved",
        "refused",
      ],
      proposal_detail_status: [
        "draft",
        "sent",
        "accepted",
        "refused",
        "expired",
        "superseded",
      ],
      proposal_sent_via: ["whatsapp", "email", "sms", "in_person", "phone"],
      proposal_status: ["sent", "accepted", "refused", "expired"],
      read_status: ["read", "unread", "not_applicable"],
      response_action: [
        "pause_rule",
        "advance_stage",
        "notify_operator",
        "none",
      ],
      rule_execution_status: [
        "scheduled",
        "pending_approval",
        "executing",
        "executed",
        "blocked",
        "failed",
        "cancelled",
        "skipped",
      ],
      rule_step_channel: [
        "whatsapp",
        "email",
        "sms",
        "call_trigger",
        "internal_task",
      ],
      scheduled_message_status: ["pending", "sent", "cancelled", "failed"],
      sensitivity_level: ["low", "medium", "high"],
      validation_status_type: ["valid", "alert", "invalid"],
    },
  },
} as const
