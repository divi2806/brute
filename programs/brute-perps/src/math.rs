use anchor_lang::prelude::*;

use crate::errors::BruteError;
use crate::state::{Position, FUNDING_SCALE, LONG};

pub fn compute_pnl(pos: &Position, exit_price_micro_usd: i64) -> Result<i64> {
    let price_delta = exit_price_micro_usd
        .checked_sub(pos.entry_price_micro_usd)
        .ok_or(error!(BruteError::MathOverflow))?;

    let pnl_raw = (price_delta as i128)
        .checked_mul(pos.size_usd as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(pos.entry_price_micro_usd as i128)
        .ok_or(error!(BruteError::MathOverflow))?;

    let pnl = if pos.side == LONG { pnl_raw } else { -pnl_raw };
    i64::try_from(pnl).map_err(|_| error!(BruteError::MathOverflow))
}

pub fn compute_funding_payment(pos: &Position, current_funding_index: i64) -> Result<i64> {
    let delta = current_funding_index
        .checked_sub(pos.entry_funding_index)
        .ok_or(error!(BruteError::MathOverflow))?;

    let payment = (delta as i128)
        .checked_mul(pos.size_usd as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(FUNDING_SCALE as i128)
        .ok_or(error!(BruteError::MathOverflow))?;

    let signed = if pos.side == LONG { payment } else { -payment };
    i64::try_from(signed).map_err(|_| error!(BruteError::MathOverflow))
}

pub fn is_liquidatable(
    pos: &Position,
    exit_price_micro_usd: i64,
    current_funding_index: i64,
    maint_margin_bps: u16,
) -> Result<bool> {
    let pnl = compute_pnl(pos, exit_price_micro_usd)?;
    let funding = compute_funding_payment(pos, current_funding_index)?;
    let effective_collateral = pos
        .collateral_usd
        .checked_add(pnl)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_sub(funding)
        .ok_or(error!(BruteError::MathOverflow))?;

    let required_margin = (pos.size_usd as i128)
        .checked_mul(maint_margin_bps as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(10_000)
        .ok_or(error!(BruteError::MathOverflow))?;

    Ok((effective_collateral as i128) < required_margin)
}

pub fn compute_funding_delta(
    open_interest_long: i64,
    open_interest_short: i64,
    max_rate_bps: i64,
    elapsed_seconds: i64,
) -> Result<i64> {
    let total = open_interest_long
        .checked_add(open_interest_short)
        .ok_or(error!(BruteError::MathOverflow))?;
    if total == 0 || elapsed_seconds <= 0 {
        return Ok(0);
    }

    let skew_scaled = ((open_interest_long - open_interest_short) as i128)
        .checked_mul(FUNDING_SCALE as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(total as i128)
        .ok_or(error!(BruteError::MathOverflow))?;

    let delta = skew_scaled
        .checked_mul(max_rate_bps as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(10_000)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_mul(elapsed_seconds as i128)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(28_800)
        .ok_or(error!(BruteError::MathOverflow))?;

    i64::try_from(delta).map_err(|_| error!(BruteError::MathOverflow))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::{Position, SHORT};
    use anchor_lang::prelude::Pubkey;

    fn position(side: u8) -> Position {
        Position {
            owner: Pubkey::new_unique(),
            market: Pubkey::new_unique(),
            side,
            size_usd: 1_000_000_000,
            collateral_usd: 100_000_000,
            entry_price_micro_usd: 2_000_000_000,
            entry_funding_index: 0,
            opened_at: 0,
            bump: 255,
        }
    }

    #[test]
    fn long_pnl_increases_when_price_rises() {
        let pnl = compute_pnl(&position(LONG), 2_200_000_000).unwrap();
        assert_eq!(pnl, 100_000_000);
    }

    #[test]
    fn short_pnl_increases_when_price_falls() {
        let pnl = compute_pnl(&position(SHORT), 1_800_000_000).unwrap();
        assert_eq!(pnl, 100_000_000);
    }

    #[test]
    fn liquidation_trips_below_maintenance_margin() {
        let liquidatable = is_liquidatable(&position(LONG), 1_820_000_000, 0, 500).unwrap();
        assert!(liquidatable);
    }

    #[test]
    fn pnl_is_antisymmetric_between_longs_and_shorts() {
        for price in (1_200_000_000_i64..2_800_000_000_i64).step_by(50_000_000) {
            let long_pnl = compute_pnl(&position(LONG), price).unwrap();
            let short_pnl = compute_pnl(&position(SHORT), price).unwrap();
            assert_eq!(long_pnl, -short_pnl);
        }
    }

    #[test]
    fn liquidation_threshold_is_monotonic_for_long_losses() {
        let mut seen_liquidatable = false;
        for step in (0..40).rev() {
            let price = 1_000_000_000_i64 + step * 25_000_000;
            let liquidatable = is_liquidatable(&position(LONG), price, 0, 500).unwrap();
            if seen_liquidatable {
                assert!(liquidatable);
            }
            seen_liquidatable |= liquidatable;
        }
    }

    #[test]
    fn funding_payment_is_bounded_by_position_size_for_reasonable_indices() {
        for funding_index in (-FUNDING_SCALE..=FUNDING_SCALE).step_by(100_000_000) {
            let payment = compute_funding_payment(&position(LONG), funding_index).unwrap();
            assert!(payment.abs() <= 1_000_000_000);
        }
    }

    #[test]
    fn funding_delta_direction_follows_open_interest_skew() {
        let long_heavy = compute_funding_delta(2_000, 1_000, 10, 28_800).unwrap();
        let short_heavy = compute_funding_delta(1_000, 2_000, 10, 28_800).unwrap();
        assert!(long_heavy > 0);
        assert!(short_heavy < 0);
        assert_eq!(long_heavy, -short_heavy);
    }
}
