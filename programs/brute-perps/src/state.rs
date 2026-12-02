use anchor_lang::prelude::*;

pub const LONG: u8 = 0;
pub const SHORT: u8 = 1;
pub const FUNDING_SCALE: i64 = 1_000_000_000;

#[account]
#[derive(Default)]
pub struct Protocol {
    pub authority: Pubkey,
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    pub fee_vault: Pubkey,
    pub insurance_fund: i64,
    pub total_markets: u16,
    pub paused: bool,
    pub bump: u8,
    pub vault_authority_bump: u8,
    pub trigger_keeper: Pubkey,
}

#[account]
pub struct Market {
    pub symbol: [u8; 16],
    pub feed_id_hex: [u8; 64],
    pub max_leverage: u8,
    pub maint_margin_bps: u16,
    pub open_interest_long: i64,
    pub open_interest_short: i64,
    pub funding_index: i64,
    pub last_funding_ts: i64,
    pub taker_fee_bps: u16,
    pub is_active: bool,
    pub bump: u8,
}

#[account]
pub struct UserAccount {
    pub owner: Pubkey,
    pub collateral: i64,
    pub realized_pnl: i64,
    pub bump: u8,
}

#[account]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub side: u8,
    pub size_usd: i64,
    pub collateral_usd: i64,
    pub entry_price_micro_usd: i64,
    pub entry_funding_index: i64,
    pub opened_at: i64,
    pub bump: u8,
}

impl Protocol {
    pub const SIZE: usize = 8 + 32 + 32 + 32 + 32 + 8 + 2 + 1 + 1 + 1 + 32;
}

impl Market {
    pub const SIZE: usize = 8 + 16 + 64 + 1 + 2 + 8 + 8 + 8 + 8 + 2 + 1 + 1;
}

impl UserAccount {
    pub const SIZE: usize = 8 + 32 + 8 + 8 + 1;
}

impl Position {
    pub const SIZE: usize = 8 + 32 + 32 + 1 + 8 + 8 + 8 + 8 + 8 + 1;
}
