
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "abyss_versions": {
                  Row: {
                    "created_at": string,"version_name": string | null,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"version_name"?: string | null,"version_number": number
                  }
                  Update: {
                    "created_at"?: string,"version_name"?: string | null,"version_number"?: number
                  }
                  Relationships: [
                    
                  ]
                },"account": {
                  Row: {
                    "accessToken": string | null,"accessTokenExpiresAt": string | null,"accountId": string,"createdAt": string,"id": string,"idToken": string | null,"password": string | null,"providerId": string,"refreshToken": string | null,"refreshTokenExpiresAt": string | null,"scope": string | null,"updatedAt": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accessToken"?: string | null,"accessTokenExpiresAt"?: string | null,"accountId": string,"createdAt"?: string,"id": string,"idToken"?: string | null,"password"?: string | null,"providerId": string,"refreshToken"?: string | null,"refreshTokenExpiresAt"?: string | null,"scope"?: string | null,"updatedAt": string,"userId": string
                  }
                  Update: {
                    "accessToken"?: string | null,"accessTokenExpiresAt"?: string | null,"accountId"?: string,"createdAt"?: string,"id"?: string,"idToken"?: string | null,"password"?: string | null,"providerId"?: string,"refreshToken"?: string | null,"refreshTokenExpiresAt"?: string | null,"scope"?: string | null,"updatedAt"?: string,"userId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_userId_fkey"
      columns: ["userId"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"app_keys": {
                  Row: {
                    "challenge": string | null,"code_expires_at": string | null,"code_hash": string | null,"created_at": string,"id": string,"key_hash": string | null,"last_used_at": string | null,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge"?: string | null,"code_expires_at"?: string | null,"code_hash"?: string | null,"created_at"?: string,"id"?: string,"key_hash"?: string | null,"last_used_at"?: string | null,"name": string,"user_id": string
                  }
                  Update: {
                    "challenge"?: string | null,"code_expires_at"?: string | null,"code_hash"?: string | null,"created_at"?: string,"id"?: string,"key_hash"?: string | null,"last_used_at"?: string | null,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_keys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"battle_usage_opt_ins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "battle_usage_opt_ins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"character_stats_abyss": {
                  Row: {
                    "character_id": number,"created_at": string,"ownership": number | null,"ownership_rate": number | null,"usage": number | null,"usage_rate": number | null,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "character_id": number,"created_at"?: string,"ownership"?: number | null,"ownership_rate"?: number | null,"usage"?: number | null,"usage_rate"?: number | null,"version_number": number
                  }
                  Update: {
                    "character_id"?: number,"created_at"?: string,"ownership"?: number | null,"ownership_rate"?: number | null,"usage"?: number | null,"usage_rate"?: number | null,"version_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "character_stats_abyss_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "characters"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "character_stats_abyss_version_number_fkey"
      columns: ["version_number"]
isOneToOne: false
      referencedRelation: "abyss_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"character_stats_stygian": {
                  Row: {
                    "character_id": number,"created_at": string,"ownership": number | null,"ownership_rate": number | null,"usage": number | null,"usage_rate": number | null,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "character_id": number,"created_at"?: string,"ownership"?: number | null,"ownership_rate"?: number | null,"usage"?: number | null,"usage_rate"?: number | null,"version_number": number
                  }
                  Update: {
                    "character_id"?: number,"created_at"?: string,"ownership"?: number | null,"ownership_rate"?: number | null,"usage"?: number | null,"usage_rate"?: number | null,"version_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "character_stats_stygian_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "characters"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "character_stats_stygian_version_number_fkey"
      columns: ["version_number"]
isOneToOne: false
      referencedRelation: "stygian_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"characters": {
                  Row: {
                    "created_at": string,"element": string | null,"game_id": number,"name": string | null,"name_id": string,"rarity": number | null,"released_at": string | null,"weapon_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"element"?: string | null,"game_id": number,"name"?: string | null,"name_id": string,"rarity"?: number | null,"released_at"?: string | null,"weapon_type"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"element"?: string | null,"game_id"?: number,"name"?: string | null,"name_id"?: string,"rarity"?: number | null,"released_at"?: string | null,"weapon_type"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"enemies": {
                  Row: {
                    "asset": string | null,"created_at": string,"description": string | null,"enemy_name": string | null,"icon_path": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset"?: string | null,"created_at"?: string,"description"?: string | null,"enemy_name"?: string | null,"icon_path"?: string | null,"id": number
                  }
                  Update: {
                    "asset"?: string | null,"created_at"?: string,"description"?: string | null,"enemy_name"?: string | null,"icon_path"?: string | null,"id"?: number
                  }
                  Relationships: [
                    
                  ]
                },"lunaris_abyss_versions": {
                  Row: {
                    "buff_name": string | null,"close_time": string,"created_at": string,"floors": Json | null,"open_time": string,"schedule_id": number,"ys_abyss_version": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "buff_name"?: string | null,"close_time": string,"created_at"?: string,"floors"?: Json | null,"open_time": string,"schedule_id"?: number,"ys_abyss_version"?: number | null
                  }
                  Update: {
                    "buff_name"?: string | null,"close_time"?: string,"created_at"?: string,"floors"?: Json | null,"open_time"?: string,"schedule_id"?: number,"ys_abyss_version"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lunaris_abyss_versions_ys_abyss_version_fkey"
      columns: ["ys_abyss_version"]
isOneToOne: true
      referencedRelation: "abyss_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"lunaris_stygian_versions": {
                  Row: {
                    "challenge_name": string | null,"close_time": string,"created_at": string,"levels": Json | null,"open_time": string,"schedule_id": number,"ys_stygian_version": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_name"?: string | null,"close_time": string,"created_at"?: string,"levels"?: Json | null,"open_time": string,"schedule_id"?: number,"ys_stygian_version"?: number | null
                  }
                  Update: {
                    "challenge_name"?: string | null,"close_time"?: string,"created_at"?: string,"levels"?: Json | null,"open_time"?: string,"schedule_id"?: number,"ys_stygian_version"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lunaris_stygian_versions_ys_stygian_version_fkey"
      columns: ["ys_stygian_version"]
isOneToOne: true
      referencedRelation: "stygian_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"schema_migrations": {
                  Row: {
                    "applied_at": string,"filename": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string,"filename": string
                  }
                  Update: {
                    "applied_at"?: string,"filename"?: string
                  }
                  Relationships: [
                    
                  ]
                },"session": {
                  Row: {
                    "createdAt": string,"expiresAt": string,"id": string,"ipAddress": string | null,"token": string,"updatedAt": string,"userAgent": string | null,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"expiresAt": string,"id": string,"ipAddress"?: string | null,"token": string,"updatedAt": string,"userAgent"?: string | null,"userId": string
                  }
                  Update: {
                    "createdAt"?: string,"expiresAt"?: string,"id"?: string,"ipAddress"?: string | null,"token"?: string,"updatedAt"?: string,"userAgent"?: string | null,"userId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_userId_fkey"
      columns: ["userId"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"stygian_team_clear_videos": {
                  Row: {
                    "char_names": (string)[],"clear_key": string,"cost": number | null,"difficulty": string,"enemy_id": number,"team_key": string,"time_s": number | null,"updated_at": string,"video_url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "char_names"?: (string)[],"clear_key": string,"cost"?: number | null,"difficulty": string,"enemy_id": number,"team_key": string,"time_s"?: number | null,"updated_at"?: string,"video_url": string
                  }
                  Update: {
                    "char_names"?: (string)[],"clear_key"?: string,"cost"?: number | null,"difficulty"?: string,"enemy_id"?: number,"team_key"?: string,"time_s"?: number | null,"updated_at"?: string,"video_url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stygian_team_clear_videos_enemy_id_fkey"
      columns: ["enemy_id"]
isOneToOne: false
      referencedRelation: "enemies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stygian_team_clear_videos_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    }
                  ]
                },"stygian_version_enemies": {
                  Row: {
                    "enemy_id": number,"slot_index": number,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "enemy_id": number,"slot_index": number,"version_number": number
                  }
                  Update: {
                    "enemy_id"?: number,"slot_index"?: number,"version_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stygian_version_enemies_enemy_id_fkey"
      columns: ["enemy_id"]
isOneToOne: false
      referencedRelation: "enemies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stygian_version_enemies_version_number_fkey"
      columns: ["version_number"]
isOneToOne: false
      referencedRelation: "stygian_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"stygian_versions": {
                  Row: {
                    "created_at": string,"version_name": string | null,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"version_name"?: string | null,"version_number": number
                  }
                  Update: {
                    "created_at"?: string,"version_name"?: string | null,"version_number"?: number
                  }
                  Relationships: [
                    
                  ]
                },"team_characters": {
                  Row: {
                    "character_id": number,"team_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "character_id": number,"team_key": string
                  }
                  Update: {
                    "character_id"?: number,"team_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_characters_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "characters"
      referencedColumns: ["game_id"]
    },{
      foreignKeyName: "team_characters_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    }
                  ]
                },"team_stats_abyss": {
                  Row: {
                    "created_at": string,"field_1_rate": number,"field_2_rate": number,"has_total": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"field_1_rate": number,"field_2_rate": number,"has_total": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
                  }
                  Update: {
                    "created_at"?: string,"field_1_rate"?: number,"field_2_rate"?: number,"has_total"?: number,"team_key"?: string,"usage_rate"?: number,"usage_total"?: number,"version_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_stats_abyss_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    },{
      foreignKeyName: "team_stats_abyss_version_number_fkey"
      columns: ["version_number"]
isOneToOne: false
      referencedRelation: "abyss_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"team_stats_stygian": {
                  Row: {
                    "created_at": string,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"has_total": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"has_total": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
                  }
                  Update: {
                    "created_at"?: string,"field_1_rate"?: number,"field_2_rate"?: number,"field_3_rate"?: number,"has_total"?: number,"team_key"?: string,"usage_rate"?: number,"usage_total"?: number,"version_number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_stats_stygian_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    },{
      foreignKeyName: "team_stats_stygian_version_number_fkey"
      columns: ["version_number"]
isOneToOne: false
      referencedRelation: "stygian_versions"
      referencedColumns: ["version_number"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"team_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"team_key": string
                  }
                  Update: {
                    "created_at"?: string,"team_key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user": {
                  Row: {
                    "createdAt": string,"email": string,"emailVerified": boolean,"id": string,"image": string | null,"name": string,"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"email": string,"emailVerified": boolean,"id": string,"image"?: string | null,"name": string,"updatedAt"?: string
                  }
                  Update: {
                    "createdAt"?: string,"email"?: string,"emailVerified"?: boolean,"id"?: string,"image"?: string | null,"name"?: string,"updatedAt"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_achievements": {
                  Row: {
                    "achievements": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "achievements": NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "achievements"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_achievements_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_audit_ignored": {
                  Row: {
                    "ignored": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ignored": NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "ignored"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_audit_ignored_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_battle_records": {
                  Row: {
                    "created_at": string,"mode": string,"owned_character_ids": (number)[] | null,"owned_read_at": string | null,"record": NonNullable<Json>,"schedule_id": number,"server": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"mode": string,"owned_character_ids"?: (number)[] | null,"owned_read_at"?: string | null,"record": NonNullable<Json>,"schedule_id": number,"server": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"mode"?: string,"owned_character_ids"?: (number)[] | null,"owned_read_at"?: string | null,"record"?: NonNullable<Json>,"schedule_id"?: number,"server"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_battle_records_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_battle_teams": {
                  Row: {
                    "best_result": number | null,"best_seconds": number | null,"created_at": string,"difficulty": number,"mode": string,"part": number,"schedule_id": number,"server": string,"stage": number,"team_key": string,"traveler_element": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "best_result"?: number | null,"best_seconds"?: number | null,"created_at"?: string,"difficulty"?: number,"mode": string,"part"?: number,"schedule_id": number,"server": string,"stage": number,"team_key": string,"traveler_element"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "best_result"?: number | null,"best_seconds"?: number | null,"created_at"?: string,"difficulty"?: number,"mode"?: string,"part"?: number,"schedule_id"?: number,"server"?: string,"stage"?: number,"team_key"?: string,"traveler_element"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_battle_teams_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    },{
      foreignKeyName: "user_battle_teams_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_calculator_goals": {
                  Row: {
                    "goals": NonNullable<Json>,"id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "goals"?: NonNullable<Json>,"id"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "goals"?: NonNullable<Json>,"id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_calculator_goals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_materials": {
                  Row: {
                    "materials": Json | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "materials"?: Json | null,"updated_at": string,"user_id": string
                  }
                  Update: {
                    "materials"?: Json | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_materials_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_pull_reads": {
                  Row: {
                    "banner": number,"first_id": number,"last_id": number,"pulls": number,"uid": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "banner": number,"first_id": number,"last_id": number,"pulls": number,"uid": string,"user_id": string
                  }
                  Update: {
                    "banner"?: number,"first_id"?: number,"last_id"?: number,"pulls"?: number,"uid"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_pull_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_pulls": {
                  Row: {
                    "banner": number,"id": number,"item_id": number | null,"latest_pulled_at": string | null,"pulled_at": string,"rank": number,"uid": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "banner": number,"id": number,"item_id"?: number | null,"latest_pulled_at"?: string | null,"pulled_at": string,"rank": number,"uid": string,"user_id": string
                  }
                  Update: {
                    "banner"?: number,"id"?: number,"item_id"?: number | null,"latest_pulled_at"?: string | null,"pulled_at"?: string,"rank"?: number,"uid"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_pulls_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"user_rosters": {
                  Row: {
                    "artifacts": Json | null,"id": string,"roster": NonNullable<Json>,"saved_imports": Json | null,"updated_at": string,"user_id": string,"weapons": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "artifacts"?: Json | null,"id"?: string,"roster"?: NonNullable<Json>,"saved_imports"?: Json | null,"updated_at"?: string,"user_id": string,"weapons"?: Json | null
                  }
                  Update: {
                    "artifacts"?: Json | null,"id"?: string,"roster"?: NonNullable<Json>,"saved_imports"?: Json | null,"updated_at"?: string,"user_id"?: string,"weapons"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_rosters_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"verification": {
                  Row: {
                    "createdAt": string,"expiresAt": string,"id": string,"identifier": string,"updatedAt": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"expiresAt": string,"id": string,"identifier": string,"updatedAt"?: string,"value": string
                  }
                  Update: {
                    "createdAt"?: string,"expiresAt"?: string,"id"?: string,"identifier"?: string,"updatedAt"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "character_usage_avg_abyss": {
                  Row: {
                    "avg_usage_rate": number | null,"character_id": number | null,"cycles": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "character_stats_abyss_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "characters"
      referencedColumns: ["game_id"]
    }
                  ]
                },"character_usage_avg_stygian": {
                  Row: {
                    "avg_usage_rate": number | null,"character_id": number | null,"cycles": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "character_stats_stygian_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "characters"
      referencedColumns: ["game_id"]
    }
                  ]
                },"stygian_avg_teams": {
                  Row: {
                    "avg_usage_rate": number | null,"members": (string)[] | null,"members_names": (string)[] | null,"team_key": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "team_stats_stygian_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    }
                  ]
                },"stygian_character_pair_pmi": {
                  Row: {
                    "char_a": string | null,"char_b": string | null,"p_a": number | null,"p_ab": number | null,"p_b": number | null,"pmi": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"stygian_team_avg_usage": {
                  Row: {
                    "avg_usage_rate": number | null,"team_key": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "team_stats_stygian_team_key_fkey"
      columns: ["team_key"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["team_key"]
    }
                  ]
                }
          }
          Functions: {
            "dearmor":
{ Args: { "": string }; Returns: string
                           },
"gen_random_uuid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"gen_salt":
{ Args: { "": string }; Returns: string
                           },
"get_character_boss_clears_stygian":
{ Args: { "p_name_id": string }; Returns: {
              "asset": string,"boss_clears": number,"clears": number,"enemy_id": number,"enemy_name": string,"slot_index": number,"team_count": number,"version_name": string,"version_number": number
            }[]
                           },
"get_character_top_teams_by_version_abyss":
{ Args: { "p_limit"?: number,"p_name_id": string }; Returns: {
              "field_1_rate": number,"field_2_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_character_top_teams_by_version_stygian":
{ Args: { "p_limit"?: number,"p_name_id": string }; Returns: {
              "field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_character_usage_series_abyss":
{ Args: { "p_name_id": string }; Returns: {
              "ownership": number,"ownership_rate": number,"usage": number,"usage_rate": number,"version_name": string,"version_number": number
            }[]
                           },
"get_character_usage_series_stygian":
{ Args: { "p_name_id": string }; Returns: {
              "ownership": number,"ownership_rate": number,"usage": number,"usage_rate": number,"version_name": string,"version_number": number
            }[]
                           },
"get_live_stygian_clears_for_roster":
{ Args: { "p_difficulty": string,"p_enemy_ids": (number)[],"p_max_cost": number,"p_name_ids": (string)[] }; Returns: {
              "avg_usage_rate": number,"enemy_id": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"frontier": Json,"has_total": number,"members": (string)[],"members_names": (string)[],"min_cost": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_near_miss_stygian_pairs":
{ Args: { "p_min_pmi"?: number,"p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "avg_usage_rate": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"members": (string)[],"members_names": (string)[],"missing_character_a": string,"missing_character_a_name": string,"missing_character_b": string,"missing_character_b_name": string,"pmi": number,"team_key": string,"usage_rate": number,"usage_total": number
            }[]
                           },
"get_near_miss_stygian_teams":
{ Args: { "p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "avg_usage_rate": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"members": (string)[],"members_names": (string)[],"missing_character": string,"missing_character_name": string,"team_key": string,"usage_rate": number,"usage_total": number
            }[]
                           },
"get_stygian_cheap_clears_for_roster":
{ Args: { "p_difficulty"?: string,"p_enemy_ids": (number)[],"p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "avg_usage_rate": number,"enemy_id": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"min_cost": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           } |
{ Args: { "p_difficulty"?: string,"p_enemy_ids": (number)[],"p_max_cost"?: number,"p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "avg_usage_rate": number,"enemy_id": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"frontier": Json,"has_total": number,"members": (string)[],"members_names": (string)[],"min_cost": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_teams_with_characters_subset":
{ Args: { "p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "field_1_rate": number,"field_2_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_teams_with_characters_subset_stygian":
{ Args: { "p_name_ids": (string)[],"p_version_number": number }; Returns: {
              "avg_usage_rate": number,"field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"team_key": string,"usage_rate": number,"usage_total": number,"version_number": number
            }[]
                           },
"get_top_teams_for_stygian_enemy":
{ Args: { "p_enemy_id": number,"p_limit": number }; Returns: {
              "field_1_rate": number,"field_2_rate": number,"field_3_rate": number,"field_rate": number,"has_total": number,"members": (string)[],"members_names": (string)[],"slot_index": number,"team_key": string,"usage_rate": number,"usage_total": number,"version_name": string,"version_number": number
            }[]
                           },
"pgp_armor_headers":
{ Args: { "": string }; Returns: Record<string, unknown>[]
                           },
"refresh_stygian_views":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"upsert_abyss_team_batch":
{ Args: { "p_members": Json,"p_stats": Json,"p_teams": Json }; Returns: undefined
                           },
"upsert_stygian_team_batch":
{ Args: { "p_members": Json,"p_stats": Json,"p_teams": Json }; Returns: undefined
                           },
"uuid_generate_v1":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v1mc":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v3":
{ Args: { "name": string,"namespace": string }; Returns: string
                           },
"uuid_generate_v4":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v5":
{ Args: { "name": string,"namespace": string }; Returns: string
                           },
"uuid_nil":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_dns":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_oid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_url":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_x500":
{ Args: Record<PropertyKey, never>; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
