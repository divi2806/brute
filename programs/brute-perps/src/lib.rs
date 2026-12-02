#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

mod errors;
mod math;
mod oracle;
mod state;

use errors::BruteError;
use math::*;
use oracle::get_verified_price_micro_usd;
use state::*;

declare_id!("DS5WZYJHzes3oa19eX6hiZU15d782AhZKRVkuUkXfu3Y");

const LIQUIDATION_BONUS_BPS: i64 = 50;
const MAX_FUNDING_RATE_BPS: i64 = 10;
const MAX_POSITION_SIZE_USD: i64 = 50_000 * 1_000_000;
const MAX_MARKET_OPEN_INTEREST_USD: i64 = 500_000 * 1_000_000;
const MAX_MARKET_SKEW_BPS: i64 = 7_000;
const MIN_SKEW_ENFORCEMENT_USD: i64 = 10_000 * 1_000_000;

#[program]
pub mod brute_perps {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, trigger_keeper: Pubkey) -> Result<()> {
        let protocol = &mut ctx.accounts.protocol;
        protocol.authority = ctx.accounts.authority.key();
        protocol.trigger_keeper = trigger_keeper;
        protocol.collateral_mint = ctx.accounts.collateral_mint.key();
        protocol.vault = ctx.accounts.vault.key();
        protocol.fee_vault = ctx.accounts.fee_vault.key();
        protocol.insurance_fund = 0;
        protocol.total_markets = 0;
        protocol.paused = false;
        protocol.bump = ctx.bumps.protocol;
        protocol.vault_authority_bump = ctx.bumps.vault_authority;
        Ok(())
    }

    pub fn set_trigger_keeper(ctx: Context<AdminProtocol>, trigger_keeper: Pubkey) -> Result<()> {
        ctx.accounts.protocol.trigger_keeper = trigger_keeper;
        Ok(())
    }

    pub fn set_paused(ctx: Context<AdminProtocol>, paused: bool) -> Result<()> {
        ctx.accounts.protocol.paused = paused;
        Ok(())
    }

    pub fn create_market(
        ctx: Context<CreateMarket>,
        symbol: [u8; 16],
        feed_id_hex: [u8; 64],
        max_leverage: u8,
        maint_margin_bps: u16,
        taker_fee_bps: u16,
    ) -> Result<()> {
        let market = &mut ctx.accounts.market;
        market.symbol = symbol;
        market.feed_id_hex = feed_id_hex;
        market.max_leverage = max_leverage;
        market.maint_margin_bps = maint_margin_bps;
        market.open_interest_long = 0;
        market.open_interest_short = 0;
        market.funding_index = 0;
        market.last_funding_ts = Clock::get()?.unix_timestamp;
        market.taker_fee_bps = taker_fee_bps;
        market.is_active = true;
        market.bump = ctx.bumps.market;

        let protocol = &mut ctx.accounts.protocol;
        protocol.total_markets = protocol
            .total_markets
            .checked_add(1)
            .ok_or(error!(BruteError::MathOverflow))?;
        Ok(())
    }

    pub fn set_market_active(ctx: Context<AdminMarket>, active: bool) -> Result<()> {
        ctx.accounts.market.is_active = active;
        Ok(())
    }

    pub fn create_user_account(ctx: Context<CreateUserAccount>) -> Result<()> {
        let account = &mut ctx.accounts.user_account;
        account.owner = ctx.accounts.user.key();
        account.collateral = 0;
        account.realized_pnl = 0;
        account.bump = ctx.bumps.user_account;
        Ok(())
    }

    pub fn deposit_collateral(ctx: Context<DepositCollateral>, amount: u64) -> Result<()> {
        require!(amount > 0, BruteError::ZeroAmount);
        require!(!ctx.accounts.protocol.paused, BruteError::ProtocolPaused);
        require_keys_eq!(
            ctx.accounts.user_token_account.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );
        require_keys_eq!(
            ctx.accounts.vault.key(),
            ctx.accounts.protocol.vault,
            BruteError::InvalidVault
        );

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_token_account.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;

        ctx.accounts.user_account.collateral = ctx
            .accounts
            .user_account
            .collateral
            .checked_add(amount as i64)
            .ok_or(error!(BruteError::MathOverflow))?;
        emit!(CollateralDeposited {
            owner: ctx.accounts.user.key(),
            user_account: ctx.accounts.user_account.key(),
            amount,
            collateral_after: ctx.accounts.user_account.collateral,
            ts: Clock::get()?.unix_timestamp,
        });
        Ok(())
    }

    pub fn withdraw_collateral(ctx: Context<WithdrawCollateral>, amount: u64) -> Result<()> {
        require!(amount > 0, BruteError::ZeroAmount);
        require_keys_eq!(
            ctx.accounts.user_token_account.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );
        require_keys_eq!(
            ctx.accounts.vault.key(),
            ctx.accounts.protocol.vault,
            BruteError::InvalidVault
        );

        let user_account = &mut ctx.accounts.user_account;
        require!(
            user_account.collateral >= amount as i64,
            BruteError::InsufficientCollateral
        );
        user_account.collateral = user_account
            .collateral
            .checked_sub(amount as i64)
            .ok_or(error!(BruteError::MathOverflow))?;

        let signer_seeds: &[&[&[u8]]] = &[&[
            b"vault_authority",
            &[ctx.accounts.protocol.vault_authority_bump],
        ]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.user_token_account.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signer_seeds,
            ),
            amount,
        )?;
        emit!(CollateralWithdrawn {
            owner: ctx.accounts.user.key(),
            user_account: ctx.accounts.user_account.key(),
            amount,
            collateral_after: ctx.accounts.user_account.collateral,
            ts: Clock::get()?.unix_timestamp,
        });
        Ok(())
    }

    pub fn open_position(
        ctx: Context<OpenPosition>,
        size_usd: i64,
        collateral_usd: i64,
        side: u8,
    ) -> Result<()> {
        require!(!ctx.accounts.protocol.paused, BruteError::ProtocolPaused);
        require!(ctx.accounts.market.is_active, BruteError::MarketInactive);
        require!(size_usd > 0, BruteError::ZeroSize);
        require!(collateral_usd > 0, BruteError::ZeroAmount);
        require!(side == LONG || side == SHORT, BruteError::InvalidSide);

        let clock = Clock::get()?;
        accrue_funding(&mut ctx.accounts.market, clock.unix_timestamp)?;
        let price_micro_usd = get_verified_price_micro_usd(
            &ctx.accounts.price_update,
            &ctx.accounts.market.feed_id_hex,
            &clock,
        )?;

        let leverage_ok = collateral_usd
            .checked_mul(ctx.accounts.market.max_leverage as i64)
            .ok_or(error!(BruteError::MathOverflow))?
            >= size_usd;
        require!(leverage_ok, BruteError::ExcessiveLeverage);
        require!(
            size_usd <= MAX_POSITION_SIZE_USD,
            BruteError::PositionTooLarge
        );

        enforce_market_risk_limits(&ctx.accounts.market, size_usd, side)?;

        let fee = (size_usd as i128)
            .checked_mul(ctx.accounts.market.taker_fee_bps as i128)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_div(10_000)
            .ok_or(error!(BruteError::MathOverflow))? as i64;
        require!(collateral_usd > fee, BruteError::InsufficientCollateral);
        ctx.accounts.protocol.insurance_fund = ctx
            .accounts
            .protocol
            .insurance_fund
            .checked_add(fee)
            .ok_or(error!(BruteError::MathOverflow))?;

        let user_account = &mut ctx.accounts.user_account;
        require!(
            user_account.collateral >= collateral_usd,
            BruteError::InsufficientCollateral
        );
        user_account.collateral = user_account
            .collateral
            .checked_sub(collateral_usd)
            .ok_or(error!(BruteError::MathOverflow))?;

        if side == LONG {
            ctx.accounts.market.open_interest_long = ctx
                .accounts
                .market
                .open_interest_long
                .checked_add(size_usd)
                .ok_or(error!(BruteError::MathOverflow))?;
        } else {
            ctx.accounts.market.open_interest_short = ctx
                .accounts
                .market
                .open_interest_short
                .checked_add(size_usd)
                .ok_or(error!(BruteError::MathOverflow))?;
        }

        let position_key = ctx.accounts.position.key();
        let position = &mut ctx.accounts.position;
        position.owner = ctx.accounts.user.key();
        position.market = ctx.accounts.market.key();
        position.side = side;
        position.size_usd = size_usd;
        position.collateral_usd = collateral_usd
            .checked_sub(fee)
            .ok_or(error!(BruteError::MathOverflow))?;
        position.entry_price_micro_usd = price_micro_usd;
        position.entry_funding_index = ctx.accounts.market.funding_index;
        position.opened_at = clock.unix_timestamp;
        position.bump = ctx.bumps.position;
        emit!(PositionOpened {
            owner: ctx.accounts.user.key(),
            market: ctx.accounts.market.key(),
            position: position_key,
            side,
            size_usd,
            collateral_usd: position.collateral_usd,
            fee_usd: fee,
            entry_price_micro_usd: price_micro_usd,
            funding_index: ctx.accounts.market.funding_index,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        let clock = Clock::get()?;
        accrue_funding(&mut ctx.accounts.market, clock.unix_timestamp)?;
        let price_micro_usd = get_verified_price_micro_usd(
            &ctx.accounts.price_update,
            &ctx.accounts.market.feed_id_hex,
            &clock,
        )?;

        let position = &ctx.accounts.position;
        let pnl = compute_pnl(position, price_micro_usd)?;
        let funding = compute_funding_payment(position, ctx.accounts.market.funding_index)?;
        let settlement = position
            .collateral_usd
            .checked_add(pnl)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_sub(funding)
            .ok_or(error!(BruteError::MathOverflow))?;

        reduce_open_interest(&mut ctx.accounts.market, position)?;
        settle_protocol_reserve(
            &mut ctx.accounts.protocol,
            position.collateral_usd,
            settlement,
        )?;

        if settlement > 0 {
            ctx.accounts.user_account.collateral = ctx
                .accounts
                .user_account
                .collateral
                .checked_add(settlement)
                .ok_or(error!(BruteError::MathOverflow))?;
        }
        ctx.accounts.user_account.realized_pnl = ctx
            .accounts
            .user_account
            .realized_pnl
            .checked_add(pnl)
            .ok_or(error!(BruteError::MathOverflow))?;
        emit!(PositionClosed {
            owner: ctx.accounts.user.key(),
            market: ctx.accounts.market.key(),
            position: ctx.accounts.position.key(),
            closed_by: ctx.accounts.user.key(),
            keeper: false,
            side: position.side,
            size_usd: position.size_usd,
            collateral_usd: position.collateral_usd,
            exit_price_micro_usd: price_micro_usd,
            pnl_usd: pnl,
            funding_usd: funding,
            settlement_usd: settlement,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn execute_trigger(
        ctx: Context<KeeperClosePosition>,
        opened_at: i64,
        expected_side: u8,
        expected_size: i64,
        trigger_price: i64,
        take_profit: bool,
    ) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.keeper.key(),
            ctx.accounts.protocol.trigger_keeper,
            BruteError::Unauthorized
        );
        let clock = Clock::get()?;
        accrue_funding(&mut ctx.accounts.market, clock.unix_timestamp)?;
        let price_micro_usd = get_verified_price_micro_usd(
            &ctx.accounts.price_update,
            &ctx.accounts.market.feed_id_hex,
            &clock,
        )?;

        let position = &ctx.accounts.position;
        require!(
            position.opened_at == opened_at
                && position.side == expected_side
                && position.size_usd == expected_size,
            BruteError::PositionChanged
        );
        require!(
            trigger_price > 0
                && trigger_crossed(position.side, take_profit, price_micro_usd, trigger_price),
            BruteError::TriggerNotReached
        );
        let pnl = compute_pnl(position, price_micro_usd)?;
        let funding = compute_funding_payment(position, ctx.accounts.market.funding_index)?;
        let settlement = position
            .collateral_usd
            .checked_add(pnl)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_sub(funding)
            .ok_or(error!(BruteError::MathOverflow))?;

        reduce_open_interest(&mut ctx.accounts.market, position)?;
        settle_protocol_reserve(
            &mut ctx.accounts.protocol,
            position.collateral_usd,
            settlement,
        )?;

        if settlement > 0 {
            ctx.accounts.user_account.collateral = ctx
                .accounts
                .user_account
                .collateral
                .checked_add(settlement)
                .ok_or(error!(BruteError::MathOverflow))?;
        }
        ctx.accounts.user_account.realized_pnl = ctx
            .accounts
            .user_account
            .realized_pnl
            .checked_add(pnl)
            .ok_or(error!(BruteError::MathOverflow))?;

        emit!(PositionClosed {
            owner: position.owner,
            market: ctx.accounts.market.key(),
            position: ctx.accounts.position.key(),
            closed_by: ctx.accounts.keeper.key(),
            keeper: true,
            side: position.side,
            size_usd: position.size_usd,
            collateral_usd: position.collateral_usd,
            exit_price_micro_usd: price_micro_usd,
            pnl_usd: pnl,
            funding_usd: funding,
            settlement_usd: settlement,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let clock = Clock::get()?;
        accrue_funding(&mut ctx.accounts.market, clock.unix_timestamp)?;
        let price_micro_usd = get_verified_price_micro_usd(
            &ctx.accounts.price_update,
            &ctx.accounts.market.feed_id_hex,
            &clock,
        )?;

        let position = &ctx.accounts.position;
        require!(
            is_liquidatable(
                position,
                price_micro_usd,
                ctx.accounts.market.funding_index,
                ctx.accounts.market.maint_margin_bps,
            )?,
            BruteError::NotLiquidatable
        );

        let pnl = compute_pnl(position, price_micro_usd)?;
        let funding = compute_funding_payment(position, ctx.accounts.market.funding_index)?;
        let remaining = position
            .collateral_usd
            .checked_add(pnl)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_sub(funding)
            .ok_or(error!(BruteError::MathOverflow))?;
        let bonus = (position.size_usd as i128)
            .checked_mul(LIQUIDATION_BONUS_BPS as i128)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_div(10_000)
            .ok_or(error!(BruteError::MathOverflow))? as i64;

        reduce_open_interest(&mut ctx.accounts.market, position)?;
        settle_protocol_reserve(
            &mut ctx.accounts.protocol,
            position.collateral_usd,
            remaining,
        )?;

        if remaining > bonus {
            ctx.accounts.liquidated_user_account.collateral = ctx
                .accounts
                .liquidated_user_account
                .collateral
                .checked_add(remaining - bonus)
                .ok_or(error!(BruteError::MathOverflow))?;
            ctx.accounts.keeper_user_account.collateral = ctx
                .accounts
                .keeper_user_account
                .collateral
                .checked_add(bonus)
                .ok_or(error!(BruteError::MathOverflow))?;
        } else if remaining > 0 {
            ctx.accounts.keeper_user_account.collateral = ctx
                .accounts
                .keeper_user_account
                .collateral
                .checked_add(remaining)
                .ok_or(error!(BruteError::MathOverflow))?;
        }
        emit!(PositionLiquidated {
            owner: position.owner,
            keeper: ctx.accounts.keeper.key(),
            market: ctx.accounts.market.key(),
            position: ctx.accounts.position.key(),
            side: position.side,
            size_usd: position.size_usd,
            collateral_usd: position.collateral_usd,
            exit_price_micro_usd: price_micro_usd,
            pnl_usd: pnl,
            funding_usd: funding,
            remaining_usd: remaining,
            bonus_usd: bonus,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn update_funding(ctx: Context<UpdateFunding>) -> Result<()> {
        let clock = Clock::get()?;
        accrue_funding(&mut ctx.accounts.market, clock.unix_timestamp)
    }

    pub fn fund_reserve(ctx: Context<FundReserve>, amount: u64) -> Result<()> {
        require!(amount > 0, BruteError::ZeroAmount);
        let credit = i64::try_from(amount).map_err(|_| BruteError::MathOverflow)?;
        let reserve = ctx
            .accounts
            .protocol
            .insurance_fund
            .checked_add(credit)
            .ok_or(BruteError::MathOverflow)?;
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.source.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.depositor.to_account_info(),
                },
            ),
            amount,
        )?;
        ctx.accounts.protocol.insurance_fund = reserve;
        Ok(())
    }

    pub fn collect_fees(ctx: Context<CollectFees>, amount: u64) -> Result<()> {
        require!(amount > 0, BruteError::ZeroAmount);
        require_keys_eq!(
            ctx.accounts.vault.key(),
            ctx.accounts.protocol.vault,
            BruteError::InvalidVault
        );
        require_keys_eq!(
            ctx.accounts.fee_vault.key(),
            ctx.accounts.protocol.fee_vault,
            BruteError::InvalidVault
        );
        require_keys_eq!(
            ctx.accounts.vault.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );
        require_keys_eq!(
            ctx.accounts.fee_vault.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );
        require!(
            ctx.accounts.protocol.insurance_fund >= amount as i64,
            BruteError::InsufficientLiquidity
        );

        ctx.accounts.protocol.insurance_fund = ctx
            .accounts
            .protocol
            .insurance_fund
            .checked_sub(amount as i64)
            .ok_or(error!(BruteError::MathOverflow))?;

        let signer_seeds: &[&[&[u8]]] = &[&[
            b"vault_authority",
            &[ctx.accounts.protocol.vault_authority_bump],
        ]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.fee_vault.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signer_seeds,
            ),
            amount,
        )?;
        Ok(())
    }

    pub fn withdraw_fees(ctx: Context<WithdrawFees>, amount: u64) -> Result<()> {
        require!(amount > 0, BruteError::ZeroAmount);
        require_keys_eq!(
            ctx.accounts.fee_vault.key(),
            ctx.accounts.protocol.fee_vault,
            BruteError::InvalidVault
        );
        require_keys_eq!(
            ctx.accounts.destination.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );
        require_keys_eq!(
            ctx.accounts.fee_vault.mint,
            ctx.accounts.protocol.collateral_mint,
            BruteError::InvalidMint
        );

        let signer_seeds: &[&[&[u8]]] = &[&[
            b"vault_authority",
            &[ctx.accounts.protocol.vault_authority_bump],
        ]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.fee_vault.to_account_info(),
                    to: ctx.accounts.destination.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                signer_seeds,
            ),
            amount,
        )?;
        Ok(())
    }
}

#[event]
pub struct CollateralDeposited {
    pub owner: Pubkey,
    pub user_account: Pubkey,
    pub amount: u64,
    pub collateral_after: i64,
    pub ts: i64,
}

#[event]
pub struct CollateralWithdrawn {
    pub owner: Pubkey,
    pub user_account: Pubkey,
    pub amount: u64,
    pub collateral_after: i64,
    pub ts: i64,
}

#[event]
pub struct PositionOpened {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub position: Pubkey,
    pub side: u8,
    pub size_usd: i64,
    pub collateral_usd: i64,
    pub fee_usd: i64,
    pub entry_price_micro_usd: i64,
    pub funding_index: i64,
    pub ts: i64,
}

#[event]
pub struct PositionClosed {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub position: Pubkey,
    pub closed_by: Pubkey,
    pub keeper: bool,
    pub side: u8,
    pub size_usd: i64,
    pub collateral_usd: i64,
    pub exit_price_micro_usd: i64,
    pub pnl_usd: i64,
    pub funding_usd: i64,
    pub settlement_usd: i64,
    pub ts: i64,
}

#[event]
pub struct PositionLiquidated {
    pub owner: Pubkey,
    pub keeper: Pubkey,
    pub market: Pubkey,
    pub position: Pubkey,
    pub side: u8,
    pub size_usd: i64,
    pub collateral_usd: i64,
    pub exit_price_micro_usd: i64,
    pub pnl_usd: i64,
    pub funding_usd: i64,
    pub remaining_usd: i64,
    pub bonus_usd: i64,
    pub ts: i64,
}

fn accrue_funding(market: &mut Account<Market>, now: i64) -> Result<()> {
    let elapsed = now
        .checked_sub(market.last_funding_ts)
        .ok_or(error!(BruteError::MathOverflow))?;
    let delta = compute_funding_delta(
        market.open_interest_long,
        market.open_interest_short,
        MAX_FUNDING_RATE_BPS,
        elapsed,
    )?;
    market.funding_index = market
        .funding_index
        .checked_add(delta)
        .ok_or(error!(BruteError::MathOverflow))?;
    market.last_funding_ts = now;
    Ok(())
}

fn trigger_crossed(side: u8, take_profit: bool, price: i64, trigger: i64) -> bool {
    match (side, take_profit) {
        (LONG, true) | (SHORT, false) => price >= trigger,
        (SHORT, true) | (LONG, false) => price <= trigger,
        _ => false,
    }
}

fn reduce_open_interest(market: &mut Account<Market>, position: &Position) -> Result<()> {
    if position.side == LONG {
        market.open_interest_long = market
            .open_interest_long
            .checked_sub(position.size_usd)
            .ok_or(error!(BruteError::MathOverflow))?;
    } else {
        market.open_interest_short = market
            .open_interest_short
            .checked_sub(position.size_usd)
            .ok_or(error!(BruteError::MathOverflow))?;
    }
    Ok(())
}

fn enforce_market_risk_limits(market: &Market, size_usd: i64, side: u8) -> Result<()> {
    let next_long = if side == LONG {
        market
            .open_interest_long
            .checked_add(size_usd)
            .ok_or(error!(BruteError::MathOverflow))?
    } else {
        market.open_interest_long
    };
    let next_short = if side == SHORT {
        market
            .open_interest_short
            .checked_add(size_usd)
            .ok_or(error!(BruteError::MathOverflow))?
    } else {
        market.open_interest_short
    };
    let total = next_long
        .checked_add(next_short)
        .ok_or(error!(BruteError::MathOverflow))?;
    require!(
        total <= MAX_MARKET_OPEN_INTEREST_USD,
        BruteError::OpenInterestLimit
    );

    if total >= MIN_SKEW_ENFORCEMENT_USD {
        let skew = next_long
            .checked_sub(next_short)
            .ok_or(error!(BruteError::MathOverflow))?
            .abs();
        let skew_bps = (skew as i128)
            .checked_mul(10_000)
            .ok_or(error!(BruteError::MathOverflow))?
            .checked_div(total as i128)
            .ok_or(error!(BruteError::MathOverflow))? as i64;
        require!(skew_bps <= MAX_MARKET_SKEW_BPS, BruteError::SkewLimit);
    }

    Ok(())
}

fn settle_protocol_reserve(
    protocol: &mut Account<Protocol>,
    position_collateral: i64,
    settlement: i64,
) -> Result<()> {
    protocol.insurance_fund =
        compute_reserve_after_settlement(protocol.insurance_fund, position_collateral, settlement)?;
    Ok(())
}

fn compute_reserve_after_settlement(
    current_reserve: i64,
    position_collateral: i64,
    settlement: i64,
) -> Result<i64> {
    if settlement > position_collateral {
        let reserve_draw = settlement
            .checked_sub(position_collateral)
            .ok_or(error!(BruteError::MathOverflow))?;
        require!(
            current_reserve >= reserve_draw,
            BruteError::InsufficientLiquidity
        );
        return current_reserve
            .checked_sub(reserve_draw)
            .ok_or(error!(BruteError::MathOverflow));
    }

    let reserve_delta = if settlement >= 0 {
        position_collateral
            .checked_sub(settlement)
            .ok_or(error!(BruteError::MathOverflow))?
    } else {
        position_collateral
            .checked_add(settlement)
            .ok_or(error!(BruteError::MathOverflow))?
    };

    current_reserve
        .checked_add(reserve_delta)
        .ok_or(error!(BruteError::MathOverflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_market(open_interest_long: i64, open_interest_short: i64) -> Market {
        Market {
            symbol: [0; 16],
            feed_id_hex: [0; 64],
            max_leverage: 10,
            maint_margin_bps: 500,
            open_interest_long,
            open_interest_short,
            funding_index: 0,
            last_funding_ts: 0,
            taker_fee_bps: 10,
            is_active: true,
            bump: 0,
        }
    }

    #[test]
    fn trigger_threshold_depends_on_side_and_order_type() {
        for (side, take_profit, higher) in [
            (LONG, true, true),
            (SHORT, true, false),
            (LONG, false, false),
            (SHORT, false, true),
        ] {
            assert!(trigger_crossed(side, take_profit, 100, 100));
            assert_eq!(trigger_crossed(side, take_profit, 101, 100), higher);
            assert_eq!(trigger_crossed(side, take_profit, 99, 100), !higher);
        }
    }

    #[test]
    fn fees_and_losses_increase_protocol_reserve() {
        assert_eq!(
            compute_reserve_after_settlement(100, 1_000, 800).unwrap(),
            300
        );
    }

    #[test]
    fn profitable_settlement_draws_from_reserve() {
        assert_eq!(
            compute_reserve_after_settlement(500, 1_000, 1_250).unwrap(),
            250
        );
    }

    #[test]
    fn profitable_settlement_cannot_exceed_reserve() {
        let err = compute_reserve_after_settlement(100, 1_000, 1_250).unwrap_err();
        assert_eq!(err, error!(BruteError::InsufficientLiquidity));
    }

    #[test]
    fn underwater_settlement_records_net_bad_debt() {
        assert_eq!(
            compute_reserve_after_settlement(10, 100, -150).unwrap(),
            -40
        );
    }

    #[test]
    fn risk_limits_reject_excessive_open_interest() {
        let market = test_market(MAX_MARKET_OPEN_INTEREST_USD, 0);
        let err = enforce_market_risk_limits(&market, 1, SHORT).unwrap_err();
        assert_eq!(err, error!(BruteError::OpenInterestLimit));
    }

    #[test]
    fn risk_limits_reject_excessive_skew() {
        let market = test_market(90_000 * 1_000_000, 10_000 * 1_000_000);
        let err = enforce_market_risk_limits(&market, 1_000 * 1_000_000, LONG).unwrap_err();
        assert_eq!(err, error!(BruteError::SkewLimit));
    }

    #[test]
    fn risk_limits_allow_bootstrapping_small_one_sided_markets() {
        let market = test_market(0, 0);
        enforce_market_risk_limits(&market, 1_000 * 1_000_000, LONG).unwrap();
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    pub upgrade_authority: Signer<'info>,
    #[account(
        seeds = [crate::ID.as_ref()],
        bump,
        seeds::program = anchor_lang::solana_program::bpf_loader_upgradeable::ID,
        constraint = program_data.upgrade_authority_address == Some(upgrade_authority.key()) @ BruteError::Unauthorized,
    )]
    pub program_data: Account<'info, ProgramData>,
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = Protocol::SIZE,
        seeds = [b"protocol"],
        bump,
    )]
    pub protocol: Account<'info, Protocol>,
    pub collateral_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        token::mint = collateral_mint,
        token::authority = vault_authority,
    )]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = authority,
        token::mint = collateral_mint,
        token::authority = vault_authority,
    )]
    pub fee_vault: Account<'info, TokenAccount>,
    /// CHECK: PDA token authority only signs with seeds.
    #[account(seeds = [b"vault_authority"], bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct AdminProtocol<'info> {
    #[account(mut, has_one = authority @ BruteError::Unauthorized)]
    pub protocol: Account<'info, Protocol>,
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(symbol: [u8; 16])]
pub struct CreateMarket<'info> {
    #[account(mut, has_one = authority @ BruteError::Unauthorized)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = Market::SIZE,
        seeds = [b"market", symbol.as_ref()],
        bump,
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminMarket<'info> {
    #[account(has_one = authority @ BruteError::Unauthorized)]
    pub protocol: Account<'info, Protocol>,
    pub authority: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct CreateUserAccount<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        init,
        payer = user,
        space = UserAccount::SIZE,
        seeds = [b"user", user.key().as_ref()],
        bump,
    )]
    pub user_account: Account<'info, UserAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositCollateral<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub protocol: Account<'info, Protocol>,
    #[account(
        mut,
        seeds = [b"user", user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.owner == user.key() @ BruteError::Unauthorized,
    )]
    pub user_account: Account<'info, UserAccount>,
    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawCollateral<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub protocol: Account<'info, Protocol>,
    #[account(
        mut,
        seeds = [b"user", user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.owner == user.key() @ BruteError::Unauthorized,
    )]
    pub user_account: Account<'info, UserAccount>,
    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: PDA token authority only signs with seeds.
    #[account(seeds = [b"vault_authority"], bump = protocol.vault_authority_bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(size_usd: i64, collateral_usd: i64, side: u8)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"user", user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.owner == user.key() @ BruteError::Unauthorized,
    )]
    pub user_account: Account<'info, UserAccount>,
    #[account(
        init,
        payer = user,
        space = Position::SIZE,
        seeds = [b"position", user.key().as_ref(), market.key().as_ref()],
        bump,
    )]
    pub position: Account<'info, Position>,
    /// CHECK: Pyth receiver account is validated in oracle.rs.
    pub price_update: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"user", user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.owner == user.key() @ BruteError::Unauthorized,
    )]
    pub user_account: Account<'info, UserAccount>,
    #[account(
        mut,
        seeds = [b"position", user.key().as_ref(), market.key().as_ref()],
        bump = position.bump,
        close = user,
        constraint = position.owner == user.key() @ BruteError::Unauthorized,
        constraint = position.market == market.key() @ BruteError::Unauthorized,
    )]
    pub position: Account<'info, Position>,
    /// CHECK: Pyth receiver account is validated in oracle.rs.
    pub price_update: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct KeeperClosePosition<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(mut, seeds = [b"protocol"], bump = protocol.bump)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    /// CHECK: Position owner is validated against user_account and position seeds.
    pub user: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [b"user", user.key().as_ref()],
        bump = user_account.bump,
        constraint = user_account.owner == user.key() @ BruteError::Unauthorized,
    )]
    pub user_account: Account<'info, UserAccount>,
    #[account(
        mut,
        seeds = [b"position", user.key().as_ref(), market.key().as_ref()],
        bump = position.bump,
        close = keeper,
        constraint = position.owner == user.key() @ BruteError::Unauthorized,
        constraint = position.market == market.key() @ BruteError::Unauthorized,
    )]
    pub position: Account<'info, Position>,
    /// CHECK: Pyth receiver account is validated in oracle.rs.
    pub price_update: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(mut)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"position", position.owner.as_ref(), market.key().as_ref()],
        bump = position.bump,
        close = keeper,
        constraint = position.market == market.key() @ BruteError::Unauthorized,
    )]
    pub position: Account<'info, Position>,
    #[account(
        mut,
        seeds = [b"user", position.owner.as_ref()],
        bump = liquidated_user_account.bump,
        constraint = liquidated_user_account.owner == position.owner @ BruteError::Unauthorized,
    )]
    pub liquidated_user_account: Account<'info, UserAccount>,
    #[account(
        mut,
        seeds = [b"user", keeper.key().as_ref()],
        bump = keeper_user_account.bump,
        constraint = keeper_user_account.owner == keeper.key() @ BruteError::Unauthorized,
    )]
    pub keeper_user_account: Account<'info, UserAccount>,
    /// CHECK: Pyth receiver account is validated in oracle.rs.
    pub price_update: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct UpdateFunding<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct FundReserve<'info> {
    pub depositor: Signer<'info>,
    #[account(mut, seeds = [b"protocol"], bump = protocol.bump, has_one = vault)]
    pub protocol: Account<'info, Protocol>,
    #[account(mut, constraint = source.owner == depositor.key() @ BruteError::Unauthorized,
        constraint = source.mint == protocol.collateral_mint @ BruteError::InvalidMint,
        constraint = source.key() != vault.key() @ BruteError::InvalidVault)]
    pub source: Account<'info, TokenAccount>,
    #[account(mut, constraint = vault.mint == protocol.collateral_mint @ BruteError::InvalidMint)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CollectFees<'info> {
    #[account(mut, has_one = authority @ BruteError::Unauthorized)]
    pub protocol: Account<'info, Protocol>,
    pub authority: Signer<'info>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub fee_vault: Account<'info, TokenAccount>,
    /// CHECK: PDA token authority only signs with seeds.
    #[account(seeds = [b"vault_authority"], bump = protocol.vault_authority_bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawFees<'info> {
    #[account(has_one = authority @ BruteError::Unauthorized)]
    pub protocol: Account<'info, Protocol>,
    pub authority: Signer<'info>,
    #[account(mut)]
    pub fee_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub destination: Account<'info, TokenAccount>,
    /// CHECK: PDA token authority only signs with seeds.
    #[account(seeds = [b"vault_authority"], bump = protocol.vault_authority_bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}
