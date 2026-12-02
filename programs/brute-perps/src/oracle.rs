use anchor_lang::prelude::*;

use crate::errors::BruteError;

pub const MAX_STALENESS_SECONDS: u64 = 60;
pub const MAX_CONF_BPS: i64 = 50;
const PRICE_UPDATE_V2_DISCRIMINATOR: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];
const PYTH_RECEIVER_PROGRAM: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
const PYTH_LEGACY_RECEIVER_PROGRAM: Pubkey = pubkey!("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

pub fn get_verified_price_micro_usd(
    price_update: &UncheckedAccount,
    feed_id_hex: &[u8; 64],
    clock: &Clock,
) -> Result<i64> {
    let data = price_update.try_borrow_data()?;
    get_verified_price_micro_usd_from_data(
        price_update.owner,
        &data,
        feed_id_hex,
        clock.unix_timestamp,
    )
}

pub(crate) fn get_verified_price_micro_usd_from_data(
    owner: &Pubkey,
    data: &[u8],
    feed_id_hex: &[u8; 64],
    unix_timestamp: i64,
) -> Result<i64> {
    require!(
        owner == &PYTH_RECEIVER_PROGRAM || owner == &PYTH_LEGACY_RECEIVER_PROGRAM,
        BruteError::FeedIdMismatch
    );

    require!(data.len() >= 126, BruteError::StaleOracle);
    require!(
        data[0..8] == PRICE_UPDATE_V2_DISCRIMINATOR,
        BruteError::FeedIdMismatch
    );
    require!(data[40] == 1, BruteError::StaleOracle);

    let expected_feed = hex_to_feed_id(feed_id_hex)?;
    require!(data[41..73] == expected_feed, BruteError::FeedIdMismatch);

    let price = read_i64(&data, 73)?;
    let conf = read_u64(&data, 81)?;
    let exponent = read_i32(&data, 89)?;
    let publish_time = read_i64(&data, 93)?;

    require!(
        publish_time.saturating_add(MAX_STALENESS_SECONDS as i64) >= unix_timestamp,
        BruteError::StaleOracle
    );

    let abs_price = price.abs();
    require!(abs_price > 0, BruteError::StaleOracle);
    let conf_bps = (conf as i128)
        .checked_mul(10_000)
        .ok_or(error!(BruteError::MathOverflow))?
        .checked_div(abs_price as i128)
        .ok_or(error!(BruteError::MathOverflow))?;
    require!(
        conf_bps <= MAX_CONF_BPS as i128,
        BruteError::OracleConfidenceTooWide
    );

    let shift = exponent + 6;
    if shift >= 0 {
        price
            .checked_mul(10_i64.pow(shift as u32))
            .ok_or(error!(BruteError::MathOverflow))
    } else {
        price
            .checked_div(10_i64.pow((-shift) as u32))
            .ok_or(error!(BruteError::MathOverflow))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED_HEX: &[u8; 64] = b"e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";

    fn valid_update() -> Vec<u8> {
        let mut data = vec![0u8; 126];
        data[0..8].copy_from_slice(&PRICE_UPDATE_V2_DISCRIMINATOR);
        data[40] = 1;
        data[41..73].copy_from_slice(&hex_to_feed_id(FEED_HEX).unwrap());
        data[73..81].copy_from_slice(&65_000_000_000_i64.to_le_bytes());
        data[81..89].copy_from_slice(&10_000_000_u64.to_le_bytes());
        data[89..93].copy_from_slice(&(-6_i32).to_le_bytes());
        data[93..101].copy_from_slice(&1_000_i64.to_le_bytes());
        data
    }

    #[test]
    fn parses_verified_fresh_price() {
        let price = get_verified_price_micro_usd_from_data(
            &PYTH_RECEIVER_PROGRAM,
            &valid_update(),
            FEED_HEX,
            1_030,
        )
        .unwrap();
        assert_eq!(price, 65_000_000_000);
    }

    #[test]
    fn rejects_stale_price() {
        let err = get_verified_price_micro_usd_from_data(
            &PYTH_RECEIVER_PROGRAM,
            &valid_update(),
            FEED_HEX,
            1_061,
        )
        .unwrap_err();
        assert_eq!(err, error!(BruteError::StaleOracle));
    }

    #[test]
    fn rejects_wrong_feed_id() {
        let wrong_feed = b"ff2df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";
        let err = get_verified_price_micro_usd_from_data(
            &PYTH_RECEIVER_PROGRAM,
            &valid_update(),
            wrong_feed,
            1_030,
        )
        .unwrap_err();
        assert_eq!(err, error!(BruteError::FeedIdMismatch));
    }

    #[test]
    fn rejects_wrong_owner() {
        let err = get_verified_price_micro_usd_from_data(
            &Pubkey::new_unique(),
            &valid_update(),
            FEED_HEX,
            1_030,
        )
        .unwrap_err();
        assert_eq!(err, error!(BruteError::FeedIdMismatch));
    }

    #[test]
    fn rejects_wide_confidence_interval() {
        let mut data = valid_update();
        data[82..90].copy_from_slice(&400_000_000_u64.to_le_bytes());
        let err =
            get_verified_price_micro_usd_from_data(&PYTH_RECEIVER_PROGRAM, &data, FEED_HEX, 1_030)
                .unwrap_err();
        assert_eq!(err, error!(BruteError::OracleConfidenceTooWide));
    }
}

fn read_i64(data: &[u8], offset: usize) -> Result<i64> {
    let bytes: [u8; 8] = data
        .get(offset..offset + 8)
        .ok_or(error!(BruteError::StaleOracle))?
        .try_into()
        .map_err(|_| error!(BruteError::StaleOracle))?;
    Ok(i64::from_le_bytes(bytes))
}

fn read_u64(data: &[u8], offset: usize) -> Result<u64> {
    let bytes: [u8; 8] = data
        .get(offset..offset + 8)
        .ok_or(error!(BruteError::StaleOracle))?
        .try_into()
        .map_err(|_| error!(BruteError::StaleOracle))?;
    Ok(u64::from_le_bytes(bytes))
}

fn read_i32(data: &[u8], offset: usize) -> Result<i32> {
    let bytes: [u8; 4] = data
        .get(offset..offset + 4)
        .ok_or(error!(BruteError::StaleOracle))?
        .try_into()
        .map_err(|_| error!(BruteError::StaleOracle))?;
    Ok(i32::from_le_bytes(bytes))
}

fn hex_to_feed_id(input: &[u8; 64]) -> Result<[u8; 32]> {
    let mut out = [0u8; 32];
    let mut index = 0;
    while index < 32 {
        out[index] = hex_pair(input[index * 2], input[index * 2 + 1])?;
        index += 1;
    }
    Ok(out)
}

fn hex_pair(high: u8, low: u8) -> Result<u8> {
    let hi = hex_value(high)?;
    let lo = hex_value(low)?;
    Ok((hi << 4) | lo)
}

fn hex_value(byte: u8) -> Result<u8> {
    match byte {
        b'0'..=b'9' => Ok(byte - b'0'),
        b'a'..=b'f' => Ok(byte - b'a' + 10),
        b'A'..=b'F' => Ok(byte - b'A' + 10),
        _ => err!(BruteError::FeedIdMismatch),
    }
}
