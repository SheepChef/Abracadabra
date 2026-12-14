#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Abracadabra（魔曰）完整的单文件 Python 离线解密实现

聊天助手可直接在 Python 沙盒中导入本文件，无需联网、安装依赖或阅读算法源码。
解密失败时请先核对输入。密文、密码和参数相同时，另一套实现通常也无法恢复明文，因此建议不要自行重写解密器。

1. 确认密码
- 明确是熊曰密文时，直接调用 decrypt_bear(ciphertext)，无需密码。
- 魔曰密文（含传统模式）或类型未知时，若未说明密码，先问用户“使用的是默认密码还是自定义密码？”，等用户确认后再解密。
- 确认使用默认密码时设 password = "ABRACADABRA"。自定义密码缺少时先询问，已提供时原样使用，保留大小写和空格。

2. 调用解密器
只提取密文本身，去掉说明文字和代码围栏。TXT 文件用 utf-8-sig 读取。分段密文先拼成一个字符串。
以下示例中 ciphertext 是密文字符串，password 是已确认的密码。

    from abracadabra_decrypt import decrypt_auto, decrypt_bear

    ciphertext = "".join(ciphertext.split()).lstrip(chr(0xFEFF))
    result = decrypt_auto(ciphertext, key=password)

已知是熊曰时，将最后一行换成 result = decrypt_bear(ciphertext)。
魔曰二进制原文用 output_type="BYTES"。自定义 TOTP 参数用 totp_base_key 和 totp_epoch（Unix 毫秒）。

3. 判断结果
- 普通文本返回字符串。分段解密返回按消息 ID 重组的列表，逐条处理。
- 缺段时，开启 AONT 可能得到乱码，关闭 AONT 可能只得到部分明文。请向用户确认分段是否齐全，避免将残文当作完整结果。
- 已收到的分段若校验失败，解密器会报错。请核对出错分段和解密参数。
- 若报错或出现乱码，核对密文、密码、原文类型和适用的 TOTP 时间窗口。仍无法解密时，说明失败情况和缺少的信息，勿猜测明文。

适用环境：
- ChatGPT Code Interpreter / Gemini Code Execution / DeepSeek / 本地离线 Python 3.8+ 沙盒
- 无需 pip install 任何第三方包（若环境预装 cryptography 会自动启用 C 加速，否则回退内置纯 Python AES-256）

支持解密模式：
1. 文言文仿真与密文稀释模式（含散文/骈文/论说、古文/古诗/宋词稀释、繁体密文、高级加密 AES-256-CTR/强IV/PBKDF2/TOTP/HMAC、灵活分段传输与 AONT）
2. 传统加密模式（OldInput，含标志位与无标志位）
3. 熊曰加密密文（BearDecode，2020 年后版本）

命令行调用示例：
    python abracadabra_decrypt.py --key "ABRACADABRA" "密文内容"
    python abracadabra_decrypt.py --mode auto --key "my-key" -f cipher.txt

许可证与合规边界（AIPL-1.2）：
- 本文件归属 Abracadabra（魔曰）项目，采用学术创新保护许可证 1.2（AIPL-1.2），属于源代码公开协议，非 OSI 无限制开源许可证。
- 允许个人非商业使用、学习研究、教学演示、代码审阅及符合第 4.2 条的媒体/艺术创作；未经著作权人书面授权，禁止商业用途（第 4 条）与竞争性学术用途（第 6 条）。
- 本文件中 Unishox2 解压实现移植自 Unishox2（Copyright (C) 2020 Siara Logics (cc)，Apache License 2.0），该部分遵循其原始 Apache-2.0 许可证，不适用 AIPL-1.2。
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac as _hmac
import math
import sys
import time
import zlib
from typing import Dict, List, Optional, Tuple, Union

__all__ = [
    "AbracadabraDecryptError",
    "decrypt",
    "decrypt_wenyan",
    "decrypt_old",
    "decrypt_bear",
    "decrypt_auto",
]


class AbracadabraDecryptError(ValueError):
    """魔曰解密过程中的统一异常类型。"""


# ============================================================================
# 1. 自动同步的最小化映射表（由 build-py-decrypt.mjs 从 JS 源码与 OpenCC 生成）
# ============================================================================
# >>> AUTO-GENERATED TABLES START >>>
_WENYAN_COMPACT = "a\t人莹关诚\nb\t镜畅赴\nc\t鹏新呈\nd\t曲高添\ne\t霞静停\nf\t绸美成恒\ng\t裳绿走愈\nh\t路佳达谨\ni\t岩善行\nj\t叶良称\nk\t鲤瀚见频\nl\t月明学笃\nm\t雪早听\nn\t冰宏买湛\no\t局青作昭\np\t恋遥弹\nq\t福速写褔\nr\t铃慧定朗\ns\t琴绚谈祗\nt\t家绮动攸\nu\t天寒旅徐\nv\t韵冷返咸\nw\t书银度皆\nx\t莺灵开\ny\t璃绣筑恭\nz\t雨北选弥\nA\t文临流\nB\t涧南指允\nC\t水俊换公\nD\t花捷探\nE\t风骏放淳\nF\t棋益看\nG\t楼雅报\nH\t鹤舒事\nI\t鸢智泊嘉\nJ\t灯谜现勤\nK\t雁彩迸协\nL\t星余彰永\nM\t声短需\nN\t树秋飞歆\nO\t茶乐游\nP\t竹怡求\nQ\t兰瑞御已\nR\t苗惠航忻\nS\t心和歌\nT\t语纯读谧\nU\t礼悦振\nV\t梦迷登稍\nW\t庭长任\nX\t木少留\nY\t驿近奏\nZ\t火清连尚\n0\t森远知\n1\t夏极至\n2\t光安致\n3\t林聪去竟\n4\t物秀画悉\n5\t云旧说渐\n6\t夜浩进颇\n7\t城盈信辄\n8\t春快取\n9\t空悠问\n+\t雀后笑\n/\t鹂轻视\n=\t鸳坚言曾"
WENYAN_INVERSE_TABLE: Dict[str, str] = {
    hz: sym
    for line in _WENYAN_COMPACT.split("\n")
    for sym, hzs in (line.split("\t", 1),)
    for hz in hzs
}
_HK_TO_CN_PAIRS = "侷局傢家儁俊動动協协問问堅坚報报夢梦學学寫写巖岩彈弹彌弥後后恆恒悅悦戀恋換换暢畅書书棊棋極极樂乐樓楼樹树漸渐澗涧瀰弥燈灯現现瑩莹畫画畵画癒愈禦御禮礼稱称築筑篤笃純纯絢绚綉绣綠绿綢绸綵彩綺绮緑绿緻致繡绣聰聪聲声聽听臨临舊旧葉叶蘭兰見见視视語语誠诚說说説说談谈謎谜謐谧謹谨讀读買买輒辄輕轻連连進进遊游達达遙遥遠远選选鈴铃銀银鏡镜長长開开關关雲云靈灵靜静鞦秋韻韵頗颇頻频風风飛飞餘余駿骏驛驿鯉鲤鳶鸢鴛鸳鵬鹏鶯莺鶴鹤鸝鹂鹹咸麯曲麴曲"
HK_TO_CN_PAYLOAD_TABLE: Dict[str, str] = {
    _HK_TO_CN_PAIRS[i]: _HK_TO_CN_PAIRS[i + 1]
    for i in range(0, len(_HK_TO_CN_PAIRS), 2)
}
_OLD_COMPACT = "a\t请上中之等人到年个将\nb\t得可并发过协曲闭斋峦\nc\t页于而被无挽裕斜绪镜\nd\t由把好从会帕莹盈敬粒\ne\t的在了是为有和我一与\nf\t站最号及能迟鸭呈玻据\ng\t着很此但看浩附侃汐绸\nh\t名呢又图啊棉畅蒸玫添\ni\t对地您给这下网也来你\nj\t更天去用只矽萌镁芯夸\nk\t第者所两里氢羟纽夏春\nl\t自做前二他氦汀兰竹捷\nm\t家点路至十锂羧暑夕振\nn\t区想向主四铍烃惠芳岩\no\t就新吗该不多还要让大\np\t小如成位其硼酞褔苑笋\nq\t吧每机几总碳铂涓绣悦\nr\t起它内高次氮铵奏鲤淳\ns\t非元类五使氧醇迷霁琅\nt\t首进即没市氖酯琳绫濑\nu\t后三本都时月或说已以\nv\t种快那篇万钠炔柯睿琼\nw\t长按报比信硅烷静欣束\nx\t再带才全呀磷烯柔雪冰\ny\t业却版美们硫桉寒冻玖\nz\t像走文各当氯缬妃琉璃\nA\t贴则老生达商行周证经\nB\t事场同化找建手道间式\nC\t特城型定接局问重叫通\nD\t件少面金近买听学见称\nE\t写选片体组先仅别表现\nF\t雨泊注织赴茶因设环青\nG\t数心子处作项谁分转字\nH\t砂妥鹦课栗霞鹉翌蕴憩\nI\t畔珑咫瑞玲郊蛟昱祉菁\nJ\t铁宙耕琴铃瑰旬茉砺莅\nK\t钇莉筱森曳苹踵晰砥舀\nL\t锆粟魄辉谜馅醋甄韶泪\nM\t钌倘祥善泉惦铠骏韵泣\nN\t铑筑铿智禀磊桨檀荧铭\nO\t钯骐烛蔬凛溯困炯酿瑕\nP\t银榻驿缎澟绒莺萤桅枕\nQ\t镉赞瑾程怡漱穗湍栀皆\nR\t碘礼饴舒芷麟沥描锄墩\nS\t锡彰瞻雅贮喵翊闪翎婉\nT\t钨咨涌益嵩御饶纺栩稔\nU\t铋骆橘未泰频琥囍浣裳\nV\t钕飒浇哦途瓢珀涨仓棠\nW\t祁蓬灿部涧舫曙航礁渡\nX\t旺嫦漫佑钥谧葵咩诵绮\nY\t阐译锻茜坞砌靛猫芮绚\nZ\t拌皎笙沃悟拓遨揽昼蔗\n0\t卡风水放花钾宏谊探棋\n1\t需头话曾楼钙吾恋菲遥\n2\t连系门力量钛苗氛鹤雀\n3\t书亿跟深方钒鸳鸯纸鸢\n4\t若低谈明百铬羯尧舜兆\n5\t关客读双回锰熙瀚渊灯\n6\t较品嘛单价钴阑珊雁鹂\n7\t山西动厂热锌鹃鸠昆仑\n8\t言笑度易身镓乾坤澈饺\n9\t份星千仍办锗彗聪慧磋\n+\t集费传室拉\n/\t难界指管具\n?\t相儿李早拿\n-\t科白段飞住\n.\t利红板光约\n(\t变款林夹院\n)\t服句声务游\n[\t股南社阿远\n]\t意换些必赛\n<\t届完乐彩讲\n>\t展帮且物班\n,\t何流密某房\n|\t语亚常除装\n=\t极载题刚气\n@\t米影德世坐\n#\t北招短活斯\n!\t值店树哪余\n~\t盘速座求创\n`\t梦足半视安\n$\t空歌派顶登\n%\t夜云感啦欲\n^\t边工眼街奖\n&\t获占理任实\n*\t知掉色讯克\n_\t直评往层园\n{\t留靠亦罗营\n}\t合尚产诚汨\n:\t曱朩杉杸歩\n;\t毋氕気氘氙"
OLD_INVERSE_TABLE: Dict[str, str] = {
    hz: sym
    for line in _OLD_COMPACT.split("\n")
    for sym, hzs in (line.split("\t", 1),)
    for hz in hzs
}
XIONGYUE_DICT: str = "食性很雜既溫和會誘捕動物家住山洞沒有冬眠偶爾襲擊人類呱哞嗄哈嘍啽唬咯呦嗷嗡哮嗥嗒嗚吖吃嗅嘶噔咬噗嘿嚁噤囑非常喜歡堅果魚肉蜂蜜註取象發達你覺出更盜森氏我誒怎寶麼圖現破嚄告訴樣呆萌笨拙意"
# <<< AUTO-GENERATED TABLES END <<<

NULL_STR = "孎"
ADVANCED_ENC_MAGIC = "+="
FLEXIBLE_TRANSFER_MAGIC = "/="
SIG_DECRYPT_JP = "桜込凪雫実沢"
SIG_DECRYPT_CN = "玚俟玊欤瞐珏"
PUNCTUATION_SKIP = frozenset("，。、？：“” ")

TOTP_STEPS = (
    180,
    300,
    600,
    1800,
    7200,
    21600,
    43200,
    86400,
    259200,
    432000,
    604800,
    1814400,
    2419200,
    4838400,
    14515200,
    31557600,
)


# ============================================================================
# 2. AES-256 原语（优先使用 cryptography C 加速，缺失时自动回退纯 Python 实现）
# ============================================================================
try:
    from cryptography.hazmat.primitives.ciphers import Cipher as _CryptoCipher
    from cryptography.hazmat.primitives.ciphers import algorithms as _CryptoAlg
    from cryptography.hazmat.primitives.ciphers import modes as _CryptoModes

    _HAS_CRYPTOGRAPHY = True
except Exception:
    _HAS_CRYPTOGRAPHY = False

# 纯 Python AES-256 表（仅在环境未安装 cryptography 时使用）
_AES_SBOX = (
    0x63, 0x7C, 0x77, 0x7B, 0xF2, 0x6B, 0x6F, 0xC5, 0x30, 0x01, 0x67, 0x2B, 0xFE, 0xD7, 0xAB, 0x76,
    0xCA, 0x82, 0xC9, 0x7D, 0xFA, 0x59, 0x47, 0xF0, 0xAD, 0xD4, 0xA2, 0xAF, 0x9C, 0xA4, 0x72, 0xC0,
    0xB7, 0xFD, 0x93, 0x26, 0x36, 0x3F, 0xF7, 0xCC, 0x34, 0xA5, 0xE5, 0xF1, 0x71, 0xD8, 0x31, 0x15,
    0x04, 0xC7, 0x23, 0xC3, 0x18, 0x96, 0x05, 0x9A, 0x07, 0x12, 0x80, 0xE2, 0xEB, 0x27, 0xB2, 0x75,
    0x09, 0x83, 0x2C, 0x1A, 0x1B, 0x6E, 0x5A, 0xA0, 0x52, 0x3B, 0xD6, 0xB3, 0x29, 0xE3, 0x2F, 0x84,
    0x53, 0xD1, 0x00, 0xED, 0x20, 0xFC, 0xB1, 0x5B, 0x6A, 0xCB, 0xBE, 0x39, 0x4A, 0x4C, 0x58, 0xCF,
    0xD0, 0xEF, 0xAA, 0xFB, 0x43, 0x4D, 0x33, 0x85, 0x45, 0xF9, 0x02, 0x7F, 0x50, 0x3C, 0x9F, 0xA8,
    0x51, 0xA3, 0x40, 0x8F, 0x92, 0x9D, 0x38, 0xF5, 0xBC, 0xB6, 0xDA, 0x21, 0x10, 0xFF, 0xF3, 0xD2,
    0xCD, 0x0C, 0x13, 0xEC, 0x5F, 0x97, 0x44, 0x17, 0xC4, 0xA7, 0x7E, 0x3D, 0x64, 0x5D, 0x19, 0x73,
    0x60, 0x81, 0x4F, 0xDC, 0x22, 0x2A, 0x90, 0x88, 0x46, 0xEE, 0xB8, 0x14, 0xDE, 0x5E, 0x0B, 0xDB,
    0xE0, 0x32, 0x3A, 0x0A, 0x49, 0x06, 0x24, 0x5C, 0xC2, 0xD3, 0xAC, 0x62, 0x91, 0x95, 0xE4, 0x79,
    0xE7, 0xC8, 0x37, 0x6D, 0x8D, 0xD5, 0x4E, 0xA9, 0x6C, 0x56, 0xF4, 0xEA, 0x65, 0x7A, 0xAE, 0x08,
    0xBA, 0x78, 0x25, 0x2E, 0x1C, 0xA6, 0xB4, 0xC6, 0xE8, 0xDD, 0x74, 0x1F, 0x4B, 0xBD, 0x8B, 0x8A,
    0x70, 0x3E, 0xB5, 0x66, 0x48, 0x03, 0xF6, 0x0E, 0x61, 0x35, 0x57, 0xB9, 0x86, 0xC1, 0x1D, 0x9E,
    0xE1, 0xF8, 0x98, 0x11, 0x69, 0xD9, 0x8E, 0x94, 0x9B, 0x1E, 0x87, 0xE9, 0xCE, 0x55, 0x28, 0xDF,
    0x8C, 0xA1, 0x89, 0x0D, 0xBF, 0xE6, 0x42, 0x68, 0x41, 0x99, 0x2D, 0x0F, 0xB0, 0x54, 0xBB, 0x16,
)
_AES_RCON = (0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40)


def _xtime(a: int) -> int:
    return ((a << 1) ^ 0x1B) & 0xFF if (a & 0x80) else (a << 1)


def _aes256_expand_key(key: bytes) -> List[List[int]]:
    if len(key) != 32:
        raise ValueError("AES-256 requires a 32-byte key")
    w: List[List[int]] = [list(key[i : i + 4]) for i in range(0, 32, 4)]
    for i in range(8, 60):
        temp = w[i - 1][:]
        if i % 8 == 0:
            temp = [
                _AES_SBOX[temp[1]] ^ _AES_RCON[i // 8],
                _AES_SBOX[temp[2]],
                _AES_SBOX[temp[3]],
                _AES_SBOX[temp[0]],
            ]
        elif i % 8 == 4:
            temp = [_AES_SBOX[b] for b in temp]
        prev = w[i - 8]
        w.append([prev[0] ^ temp[0], prev[1] ^ temp[1], prev[2] ^ temp[2], prev[3] ^ temp[3]])
    return [w[r * 4] + w[r * 4 + 1] + w[r * 4 + 2] + w[r * 4 + 3] for r in range(15)]


def _aes256_encrypt_block_py(rkeys: List[List[int]], block: bytes) -> bytes:
    s = [block[i] ^ rkeys[0][i] for i in range(16)]
    sbox = _AES_SBOX
    for r in range(1, 14):
        # SubBytes + ShiftRows
        s = [
            sbox[s[0]], sbox[s[5]], sbox[s[10]], sbox[s[15]],
            sbox[s[4]], sbox[s[9]], sbox[s[14]], sbox[s[3]],
            sbox[s[8]], sbox[s[13]], sbox[s[2]], sbox[s[7]],
            sbox[s[12]], sbox[s[1]], sbox[s[6]], sbox[s[11]],
        ]
        # MixColumns + AddRoundKey
        rk = rkeys[r]
        out = [0] * 16
        for c in range(0, 16, 4):
            a0, a1, a2, a3 = s[c], s[c + 1], s[c + 2], s[c + 3]
            t = a0 ^ a1 ^ a2 ^ a3
            out[c] = a0 ^ t ^ _xtime(a0 ^ a1) ^ rk[c]
            out[c + 1] = a1 ^ t ^ _xtime(a1 ^ a2) ^ rk[c + 1]
            out[c + 2] = a2 ^ t ^ _xtime(a2 ^ a3) ^ rk[c + 2]
            out[c + 3] = a3 ^ t ^ _xtime(a3 ^ a0) ^ rk[c + 3]
        s = out
    # Final round (no MixColumns)
    rk = rkeys[14]
    return bytes(
        (
            sbox[s[0]] ^ rk[0], sbox[s[5]] ^ rk[1], sbox[s[10]] ^ rk[2], sbox[s[15]] ^ rk[3],
            sbox[s[4]] ^ rk[4], sbox[s[9]] ^ rk[5], sbox[s[14]] ^ rk[6], sbox[s[3]] ^ rk[7],
            sbox[s[8]] ^ rk[8], sbox[s[13]] ^ rk[9], sbox[s[2]] ^ rk[10], sbox[s[7]] ^ rk[11],
            sbox[s[12]] ^ rk[12], sbox[s[1]] ^ rk[13], sbox[s[6]] ^ rk[14], sbox[s[11]] ^ rk[15],
        )
    )


def _aes256_ecb_encrypt_block(key: bytes, block16: bytes) -> bytes:
    if _HAS_CRYPTOGRAPHY:
        enc = _CryptoCipher(_CryptoAlg.AES(key), _CryptoModes.ECB()).encryptor()
        return enc.update(block16) + enc.finalize()
    rkeys = _aes256_expand_key(key)
    return _aes256_encrypt_block_py(rkeys, block16)


def _aes256_ctr_xor(key: bytes, iv16: bytes, data: bytes) -> bytes:
    if not data:
        return b""
    if _HAS_CRYPTOGRAPHY:
        enc = _CryptoCipher(_CryptoAlg.AES(key), _CryptoModes.CTR(iv16)).encryptor()
        return enc.update(data) + enc.finalize()
    rkeys = _aes256_expand_key(key)
    ctr_int = int.from_bytes(iv16, "big")
    mask128 = (1 << 128) - 1
    out = bytearray(len(data))
    for offset in range(0, len(data), 16):
        ks = _aes256_encrypt_block_py(rkeys, ctr_int.to_bytes(16, "big"))
        chunk = data[offset : offset + 16]
        for i, b in enumerate(chunk):
            out[offset + i] = b ^ ks[i]
        ctr_int = (ctr_int + 1) & mask128
    return bytes(out)


# ============================================================================
# 3. 压缩解压层：Safe GZIP + Unishox2 解压（含魔曰全部 13 套预设词典）
# ============================================================================
_USX_HCODES_DFLT = (0x00, 0x40, 0x80, 0xC0, 0xE0)
_USX_HCODE_LENS_DFLT = (2, 2, 2, 3, 3)
_USX_TEMPLATES = (
    "tfff-of-tfTtf:rf:rf.fffZ",
    "tfff-of-tf",
    "(fff) fff-ffff",
    "tf:rf:rf",
    None,
)

_USX_ALPHA = 0
_USX_SYM = 1
_USX_NUM = 2
_USX_DICT = 3
_USX_DELTA = 4

_USX_NIB_HEX_LOWER = 1
_USX_NIB_HEX_UPPER = 2

_USX_SETS = (
    "\0 etaoinsrlcdhupmbgwfyvkqjxz",
    "\"{}_<>:\n\0[]\\;'\t@*&?!^|\r~`\0\0\0",
    "\0,.01925-/34678() =+$%#\0\0\0\0\0",
)

_USX_NICE_LEN = 5
_USX_COUNT_BIT_LENS = (2, 4, 7, 11, 16)
_USX_COUNT_ADDER = (4, 20, 148, 2196, 67732)
_USX_UNI_BIT_LEN = (6, 12, 14, 16, 21)
_USX_UNI_ADDER = (0, 64, 4160, 20544, 86080)

_USX_VSECTIONS = (0x7F, 0xBF, 0xDF, 0xEF, 0xFF)
_USX_VSECTION_POS = (0, 4, 8, 12, 20)
_USX_VSECTION_MASK = (0x7F, 0x3F, 0x1F, 0x0F, 0x0F)
_USX_VSECTION_SHIFT = (5, 4, 3, 1, 0)
_USX_VCODE_LOOKUP = (
    (1 << 5) + 0, (1 << 5) + 0, (2 << 5) + 1, (2 << 5) + 2,
    (3 << 5) + 3, (3 << 5) + 4, (3 << 5) + 5, (3 << 5) + 6,
    (3 << 5) + 7, (3 << 5) + 7, (4 << 5) + 8, (4 << 5) + 9,
    (5 << 5) + 10, (5 << 5) + 10, (5 << 5) + 11, (5 << 5) + 11,
    (5 << 5) + 12, (5 << 5) + 12, (6 << 5) + 13, (6 << 5) + 14,
    (6 << 5) + 15, (6 << 5) + 15, (6 << 5) + 16, (6 << 5) + 16,
    (6 << 5) + 17, (6 << 5) + 17, (7 << 5) + 18, (7 << 5) + 19,
    (7 << 5) + 20, (7 << 5) + 21, (7 << 5) + 22, (7 << 5) + 23,
    (7 << 5) + 24, (7 << 5) + 25, (7 << 5) + 26, (7 << 5) + 27,
)
_USX_LEN_MASKS = (0x80, 0xC0, 0xE0, 0xF0, 0xF8, 0xFC, 0xFE, 0xFF)

_UNISHOX_FREQ_LIBS: Dict[int, Tuple[str, ...]] = {
    255: ('": "', '": ', "</", '="', '":"', "://"),
    254: ("https://", "lanzou", "pan.quark.cn", "pan.baidu.com", "aliyundrive.com", "123pan.com"),
    245: ("https://", "mypikpak.com", "mega.nz", "drive.google.com", "sharepoint.com", "1drv.ms"),
    253: ("https://", "baidu.com", "b23.tv", "bilibili.com", "weibo.com", "weixin.qq.com"),
    252: ("https://", "google.com", "youtube.com", "x.com", "twitter.com", "telegra.ph"),
    244: ("https://", "wikipedia.org", "github.com", "pages.dev", "github.io", "netlify.app"),
    251: ("https://", "pixiv.net", "nicovideo.jp", "dlsite.com", "line.me", "dmm.com"),
    250: ("https://", "nyaa.si", "bangumi.moe", "thepiratebay.org", "e-hentai.org", "exhentai.org"),
    249: ("https://", "magnet:?xt=urn:btih:", "magnet:?xt=urn:sha1:", "ed2k://", "thunder://", "torrent"),
    248: ("https://", ".cn", ".com", ".net", ".org", ".xyz"),
    247: ("https://", ".info", ".moe", ".cc", ".co", ".dev"),
    246: ("https://", ".io", ".us", ".eu", ".jp", ".de"),
    243: ("https://", ".top", ".one", ".online", ".me", ".ca"),
}


def _usx_read_bit(inp: bytes, bit_no: int) -> int:
    return inp[bit_no >> 3] & (0x80 >> (bit_no & 7))


def _usx_read_8bit_code(inp: bytes, len_bits: int, bit_no: int) -> int:
    bit_pos = bit_no & 0x07
    char_pos = bit_no >> 3
    byte_len = len_bits >> 3
    code = (inp[char_pos] << bit_pos) & 0xFF
    char_pos += 1
    if char_pos < byte_len:
        code |= inp[char_pos] >> (8 - bit_pos)
    else:
        code |= 0xFF >> (8 - bit_pos)
    return code


def _usx_read_vcode_idx(inp: bytes, len_bits: int, bit_no: int) -> Tuple[int, int]:
    if bit_no < len_bits:
        code = _usx_read_8bit_code(inp, len_bits, bit_no)
        for i in range(5):
            if code <= _USX_VSECTIONS[i]:
                vcode = _USX_VCODE_LOOKUP[
                    _USX_VSECTION_POS[i]
                    + ((code & _USX_VSECTION_MASK[i]) >> _USX_VSECTION_SHIFT[i])
                ]
                bit_no += (vcode >> 5) + 1
                if bit_no > len_bits:
                    return 99, bit_no
                return vcode & 0x1F, bit_no
    return 99, bit_no


def _usx_read_hcode_idx(
    inp: bytes,
    len_bits: int,
    bit_no: int,
    hcodes: Tuple[int, ...],
    hcode_lens: Tuple[int, ...],
) -> Tuple[int, int]:
    if not hcode_lens[_USX_ALPHA]:
        return _USX_ALPHA, bit_no
    if bit_no < len_bits:
        code = _usx_read_8bit_code(inp, len_bits, bit_no)
        for code_pos in range(5):
            hl = hcode_lens[code_pos]
            if hl > 0 and (code & _USX_LEN_MASKS[hl - 1]) == hcodes[code_pos]:
                return code_pos, bit_no + hl
    return 99, bit_no


def _usx_get_step_code_idx(
    inp: bytes, len_bits: int, bit_no: int, limit: int
) -> Tuple[int, int]:
    idx = 0
    while bit_no < len_bits and _usx_read_bit(inp, bit_no) > 0:
        idx += 1
        bit_no += 1
        if idx == limit:
            return idx, bit_no
    if bit_no >= len_bits:
        return 99, bit_no
    return idx, bit_no + 1


def _usx_get_num_from_bits(inp: bytes, len_bits: int, bit_no: int, count: int) -> int:
    if bit_no + count > len_bits:
        return -1
    ret = 0
    for shift in range(count - 1, -1, -1):
        if _usx_read_bit(inp, bit_no) > 0:
            ret |= 1 << shift
        bit_no += 1
    return ret


def _usx_read_count(inp: bytes, bit_no: int, len_bits: int) -> Tuple[int, int]:
    idx, bit_no = _usx_get_step_code_idx(inp, len_bits, bit_no, 4)
    if idx == 99:
        return -1, bit_no
    blen = _USX_COUNT_BIT_LENS[idx]
    if bit_no + blen - 1 >= len_bits:
        return -1, bit_no
    num = _usx_get_num_from_bits(inp, len_bits, bit_no, blen)
    count = num + (_USX_COUNT_ADDER[idx - 1] if idx > 0 else 0)
    return count, bit_no + blen


def _usx_read_unicode(inp: bytes, bit_no: int, len_bits: int) -> Tuple[int, int]:
    idx, bit_no = _usx_get_step_code_idx(inp, len_bits, bit_no, 5)
    if idx == 99:
        return 0x7FFFFF00 + 99, bit_no
    if idx == 5:
        idx, bit_no = _usx_get_step_code_idx(inp, len_bits, bit_no, 4)
        return 0x7FFFFF00 + idx, bit_no
    if idx >= 0:
        sign = _usx_read_bit(inp, bit_no) if bit_no < len_bits else 0
        bit_no += 1
        blen = _USX_UNI_BIT_LEN[idx]
        if bit_no + blen - 1 >= len_bits:
            return 0x7FFFFF00 + 99, bit_no
        count = _usx_get_num_from_bits(inp, len_bits, bit_no, blen)
        count += _USX_UNI_ADDER[idx]
        bit_no += blen
        return (-count if sign > 0 else count), bit_no
    return 0, bit_no


def _usx_write_utf8(out: bytearray, max_len: int, uni: int) -> None:
    if uni < (1 << 11):
        bs = (0xC0 + (uni >> 6), 0x80 + (uni & 0x3F))
    elif uni < (1 << 16):
        bs = (0xE0 + (uni >> 12), 0x80 + ((uni >> 6) & 0x3F), 0x80 + (uni & 0x3F))
    else:
        bs = (
            0xF0 + (uni >> 18),
            0x80 + ((uni >> 12) & 0x3F),
            0x80 + ((uni >> 6) & 0x3F),
            0x80 + (uni & 0x3F),
        )
    for b in bs:
        if len(out) < max_len:
            out.append(b & 0xFF)


def _usx_get_hex_char(nibble: int, hex_type: int) -> int:
    if 0 <= nibble <= 9:
        return 48 + nibble
    if hex_type < _USX_NIB_HEX_UPPER:
        return 97 + nibble - 10
    return 65 + nibble - 10


def _unishox2_decompress_bytes(
    inp: bytes, freq_seq: Tuple[str, ...], max_out: int = 2048
) -> bytes:
    """与 src/javascript/unishox2.js::unishox2_decompress 等价的字节级解压实现。"""
    hcodes = _USX_HCODES_DFLT
    hcode_lens = _USX_HCODE_LENS_DFLT
    templates = _USX_TEMPLATES

    len_bits = len(inp) << 3
    bit_no = 1  # 跳过魔数位
    dstate = _USX_ALPHA
    h = _USX_ALPHA
    is_all_upper = 0
    prev_uni = 0
    out = bytearray()

    def append_byte(b: int) -> None:
        if len(out) < max_out:
            out.append(b & 0xFF)

    def append_ascii(s: str) -> None:
        for ch in s:
            if len(out) >= max_out:
                break
            out.append(ord(ch) & 0xFF)

    while bit_no < len_bits:
        orig_bit_no = bit_no
        if dstate == _USX_DELTA or h == _USX_DELTA:
            if dstate != _USX_DELTA:
                h = dstate
            delta, bit_no = _usx_read_unicode(inp, bit_no, len_bits)
            if (delta >> 8) == 0x7FFFFF:
                spl = delta & 0xFF
                if spl == 99:
                    break
                if spl == 0:
                    append_byte(32)
                    continue
                if spl == 1:
                    h, bit_no = _usx_read_hcode_idx(inp, len_bits, bit_no, hcodes, hcode_lens)
                    if h == 99:
                        bit_no = len_bits
                        continue
                    if h == _USX_DELTA or h == _USX_ALPHA:
                        dstate = h
                        continue
                    if h == _USX_DICT:
                        dict_len, bit_no = _usx_read_count(inp, bit_no, len_bits)
                        dict_len += _USX_NICE_LEN
                        if dict_len < _USX_NICE_LEN:
                            return bytes(out)
                        dist, bit_no = _usx_read_count(inp, bit_no, len_bits)
                        dist += _USX_NICE_LEN - 1
                        if dist < _USX_NICE_LEN - 1:
                            return bytes(out)
                        for _ in range(dict_len):
                            if len(out) >= max_out:
                                break
                            out.append(out[len(out) - dist])
                        h = dstate
                        continue
                elif spl == 2:
                    append_byte(44)  # ','
                    continue
                elif spl == 3:
                    append_byte(46)  # '.'
                    continue
                elif spl == 4:
                    append_byte(10)  # '\n'
                    continue
            else:
                prev_uni += delta
                if prev_uni > 0:
                    _usx_write_utf8(out, max_out, prev_uni)
            if dstate == _USX_DELTA and h == _USX_DELTA:
                continue
        else:
            h = dstate

        c = ""
        is_upper = is_all_upper
        v, bit_no = _usx_read_vcode_idx(inp, len_bits, bit_no)
        if v == 99 or h == 99:
            bit_no = orig_bit_no
            break

        if v == 0 and h != _USX_SYM:
            if bit_no >= len_bits:
                break
            if h != _USX_NUM or dstate != _USX_DELTA:
                h, bit_no = _usx_read_hcode_idx(inp, len_bits, bit_no, hcodes, hcode_lens)
                if h == 99 or bit_no >= len_bits:
                    bit_no = orig_bit_no
                    break
            if h == _USX_ALPHA:
                if dstate == _USX_ALPHA:
                    if is_all_upper:
                        is_upper = 0
                        is_all_upper = 0
                        continue
                    v, bit_no = _usx_read_vcode_idx(inp, len_bits, bit_no)
                    if v == 99:
                        bit_no = orig_bit_no
                        break
                    if v == 0:
                        h, bit_no = _usx_read_hcode_idx(inp, len_bits, bit_no, hcodes, hcode_lens)
                        if h == 99:
                            bit_no = orig_bit_no
                            break
                        if h == _USX_ALPHA:
                            is_all_upper = 1
                            continue
                    is_upper = 1
                else:
                    dstate = _USX_ALPHA
                    continue
            elif h == _USX_DICT:
                dict_len, bit_no = _usx_read_count(inp, bit_no, len_bits)
                dict_len += _USX_NICE_LEN
                if dict_len < _USX_NICE_LEN:
                    break
                dist, bit_no = _usx_read_count(inp, bit_no, len_bits)
                dist += _USX_NICE_LEN - 1
                if dist < _USX_NICE_LEN - 1:
                    break
                for _ in range(dict_len):
                    if len(out) >= max_out:
                        break
                    out.append(out[len(out) - dist])
                continue
            elif h == _USX_DELTA:
                continue
            else:
                if h != _USX_NUM or dstate != _USX_DELTA:
                    v, bit_no = _usx_read_vcode_idx(inp, len_bits, bit_no)
                if v == 99:
                    bit_no = orig_bit_no
                    break
                if h == _USX_NUM and v == 0:
                    idx, bit_no = _usx_get_step_code_idx(inp, len_bits, bit_no, 5)
                    if idx == 99:
                        break
                    if idx == 0:
                        idx, bit_no = _usx_get_step_code_idx(inp, len_bits, bit_no, 4)
                        if idx >= 5:
                            break
                        rem, bit_no = _usx_read_count(inp, bit_no, len_bits)
                        if rem < 0:
                            break
                        tmpl = templates[idx]
                        if tmpl is None:
                            break
                        tlen = len(tmpl)
                        if rem > tlen:
                            break
                        rem = tlen - rem
                        eof = False
                        for j in range(rem):
                            c_t = tmpl[j]
                            if c_t in ("f", "r", "t", "o", "F"):
                                nlen = 4 if c_t in ("f", "F") else (3 if c_t == "r" else (2 if c_t == "t" else 1))
                                raw_char = _usx_get_num_from_bits(inp, len_bits, bit_no, nlen)
                                if raw_char < 0:
                                    eof = True
                                    break
                                append_byte(
                                    _usx_get_hex_char(
                                        raw_char,
                                        _USX_NIB_HEX_LOWER if c_t == "f" else _USX_NIB_HEX_UPPER,
                                    )
                                )
                                bit_no += nlen
                            else:
                                append_byte(ord(c_t))
                        if eof:
                            break
                    elif idx == 5:
                        bin_count, bit_no = _usx_read_count(inp, bit_no, len_bits)
                        if bin_count <= 0:
                            break
                        while bin_count > 0:
                            raw_char = _usx_get_num_from_bits(inp, len_bits, bit_no, 8)
                            if raw_char < 0:
                                break
                            append_byte(raw_char)
                            bit_no += 8
                            bin_count -= 1
                    else:
                        if idx == 2 or idx == 4:
                            nibble_count = 32
                        else:
                            nibble_count, bit_no = _usx_read_count(inp, bit_no, len_bits)
                            if nibble_count <= 0:
                                break
                        while nibble_count > 0:
                            nibble = _usx_get_num_from_bits(inp, len_bits, bit_no, 4)
                            if nibble < 0:
                                break
                            append_byte(
                                _usx_get_hex_char(
                                    nibble,
                                    _USX_NIB_HEX_LOWER if idx < 3 else _USX_NIB_HEX_UPPER,
                                )
                            )
                            if idx in (2, 4) and nibble_count in (25, 21, 17, 13):
                                append_byte(45)  # '-'
                            bit_no += 4
                            nibble_count -= 1
                        if nibble_count > 0:
                            break
                    if dstate == _USX_DELTA:
                        h = _USX_DELTA
                    continue

        if is_upper and v == 1:
            h = _USX_DELTA
            dstate = _USX_DELTA
            continue

        if h < 3 and v < 28:
            c = _USX_SETS[h][v]

        if "a" <= c <= "z":
            dstate = _USX_ALPHA
            if is_upper:
                c = chr(ord(c) - 32)
        else:
            c_code = ord(c) if c else -1
            if 48 <= c_code <= 57:
                dstate = _USX_NUM
            elif c_code == 0:
                if v == 8:
                    append_ascii("\r\n")
                elif h == _USX_NUM and v == 26:
                    cnt, bit_no = _usx_read_count(inp, bit_no, len_bits)
                    if cnt < 0:
                        break
                    cnt += 4
                    rpt_b = out[-1] if out else 0
                    for _ in range(cnt):
                        append_byte(rpt_b)
                elif h == _USX_SYM and v > 24:
                    append_ascii(freq_seq[v - 25])
                elif h == _USX_NUM and 22 < v < 26:
                    append_ascii(freq_seq[v - 20])
                else:
                    break  # Terminator
                if dstate == _USX_DELTA:
                    h = _USX_DELTA
                continue

        if dstate == _USX_DELTA:
            h = _USX_DELTA
        append_byte(ord(c) if c else 0)

    return bytes(out)


def _safe_ungzip(data: bytes) -> bytes:
    """带解压比率与上限保护的 GZIP 解压，等价于 CompressionHelper.js::safeUngzip。"""
    max_ratio = 2000
    max_output = 1536 * 1024 * 1024
    dec = zlib.decompressobj(16 + zlib.MAX_WBITS)
    chunks: List[bytes] = []
    total_out = 0
    total_in = len(data)
    remaining = data
    chunk = dec.decompress(remaining, 16384)
    while True:
        if chunk:
            total_out += len(chunk)
            consumed = max(1, total_in - len(dec.unconsumed_tail))
            if total_out > max_output:
                raise AbracadabraDecryptError("GZIP output size limit exceeded")
            if total_out > consumed * max_ratio:
                raise AbracadabraDecryptError("GZIP compression ratio limit exceeded")
            chunks.append(chunk)
        if not dec.unconsumed_tail:
            break
        chunk = dec.decompress(dec.unconsumed_tail, 16384)
    tail = dec.flush()
    if tail:
        total_out += len(tail)
        if total_out > max_output or total_out > max(1, total_in) * max_ratio:
            raise AbracadabraDecryptError("GZIP output limit exceeded")
        chunks.append(tail)
    if not dec.eof:
        raise AbracadabraDecryptError("GZIP decompression incomplete")
    return b"".join(chunks)


def _decompress(data: bytes) -> bytes:
    """依次尝试 GZIP 与 Unishox2 解压（未压缩数据原样透传）。"""
    if len(data) >= 2 and data[0] == 0x1F and data[1] == 0x8B:
        try:
            data = _safe_ungzip(data)
        except Exception:
            pass
    if len(data) >= 2 and data[-1] == 255 and 243 <= data[-2] <= 255:
        libmark = data[-2]
        freq_seq = _UNISHOX_FREQ_LIBS.get(libmark)
        if freq_seq is not None:
            data = _unishox2_decompress_bytes(data[:-2], freq_seq)
    return data


# ============================================================================
# 4. 校验、位解包、AONT 与密码学解密层
# ============================================================================
def _add_base64_padding(s: str) -> str:
    rem = len(s) % 4
    if rem == 3:
        return s + "="
    if rem == 2:
        return s + "=="
    return s


def _decode_base64_strict(s: str) -> bytes:
    padded = _add_base64_padding(s)
    try:
        return base64.b64decode(padded, validate=True)
    except Exception as exc:
        raise AbracadabraDecryptError("Error Decoding. Bad Input or Incorrect Key.") from exc


def _get_luhn_bit(data: bytes) -> int:
    digits: List[int] = []
    for num in data:
        while num > 0:
            digits.append(num % 10)
            num //= 10
    total = 0
    for i, d in enumerate(digits):
        if i % 2 != 0:
            d *= 2
            if d >= 10:
                d = (d % 10) + (d // 10)
        total += d
    return 10 - (total % 10)


def _check_luhn_bit(data: bytes) -> bool:
    if not data:
        return False
    return _get_luhn_bit(data[:-1]) == data[-1]


def _unpack_advanced_byte(b: int) -> Tuple[bool, bool, bool, bool, int]:
    size = (b >> 4) & 0x0F
    b0 = bool((b >> 0) & 1)  # UseStrongIV
    b1 = bool((b >> 1) & 1)  # UseHMAC
    b2 = bool((b >> 2) & 1)  # UsePBKDF2
    b3 = bool((b >> 3) & 1)  # UseTOTP
    return b0, b1, b2, b3, size


def _unpack_flexible_config(buf: bytes, key: Optional[str]) -> Tuple[int, int, int, bool, int]:
    if len(buf) != 6:
        raise AbracadabraDecryptError("Invalid flexible transfer header length.")
    work = bytearray(buf)
    iv = ((work[4] & 0x3F) << 8) | work[5]
    if key:
        hash1 = hashlib.sha256(key.encode("utf-8")).digest()
        concat = hash1 + bytes(((iv >> 8) & 0xFF, iv & 0xFF))
        actual_iv = hashlib.sha256(concat).digest()
        keystream = _aes256_ecb_encrypt_block(hash1, actual_iv[:16])
        work[0] ^= keystream[0]
        work[1] ^= keystream[1]
        work[2] ^= keystream[2]
        work[3] ^= keystream[3]
        work[4] ^= keystream[4] & 0xC0

    high24 = (work[0] << 16) | (work[1] << 8) | work[2]
    low24 = (work[3] << 16) | (work[4] << 8) | work[5]
    length_to_boundary = (high24 >> 15) & 0x1FF
    message_id = (high24 >> 3) & 0xFFF
    serial_number = ((high24 & 0x7) << 9) | ((low24 >> 15) & 0x1FF)
    use_aont = ((low24 >> 14) & 0x1) == 1
    return length_to_boundary, message_id, serial_number, use_aont, iv


def _totp_salt(base_key: str, epoch_ms: int, time_step_idx: int) -> bytes:
    step = TOTP_STEPS[time_step_idx] if 0 <= time_step_idx < len(TOTP_STEPS) else 0
    if step <= 0:
        raise AbracadabraDecryptError("Invalid TOTP time step.")
    base_key_hash = hashlib.sha256(base_key.encode("utf-8")).digest()
    counter = int(math.floor(epoch_ms / step / 1000))
    counter_bytes = counter.to_bytes(8, "big")
    digest = _hmac.new(base_key_hash, counter_bytes, hashlib.sha256).digest()
    offset = digest[-1] & 0x0F
    slice_bytes = digest[offset : offset + 8]
    val = int.from_bytes(slice_bytes, "big")
    val &= (1 << (len(slice_bytes) * 8 - 1)) - 1
    return str(val % (10 ** 16)).zfill(16).encode("utf-8")


def _decrypt_payload(
    data: bytes,
    key: str,
    advanced_cfg: Optional[Tuple[bool, bool, bool, bool, int]] = None,
    totp_epoch: Optional[int] = None,
    totp_base_key: Optional[str] = None,
) -> bytes:
    key_bytes = key.encode("utf-8")
    key_hash = hashlib.sha256(key_bytes).digest()

    if advanced_cfg is None:
        if len(data) < 2:
            raise AbracadabraDecryptError("Error Decoding. Bad Input or Incorrect Key.")
        rand_bytes = data[-2:]
        cipher_body = data[:-2]
        iv = hashlib.sha256(key_hash + rand_bytes).digest()[:16]
        return _aes256_ctr_xor(key_hash, iv, cipher_body)

    use_strong_iv, use_hmac, use_pbkdf2, use_totp, totp_step = advanced_cfg
    iv_len = 16 if use_strong_iv else 2
    if len(data) < iv_len:
        raise AbracadabraDecryptError("Error Decoding. Bad Input or Incorrect Key.")
    rand_bytes = data[-iv_len:]
    body = data[:-iv_len]

    if use_strong_iv:
        iv = rand_bytes
    else:
        iv = hashlib.sha256(key_hash + rand_bytes).digest()[:16]

    if use_pbkdf2 and not use_totp:
        if len(body) < 16:
            raise AbracadabraDecryptError("Error Decoding. Bad Input or Incorrect Key.")
        salt = body[-16:]
        body = body[:-16]
        key_hash = hashlib.pbkdf2_hmac("sha256", key_bytes, salt, 100000, dklen=32)
    elif use_pbkdf2 and use_totp:
        epoch_ms = int(time.time() * 1000) if totp_epoch is None else int(totp_epoch)
        base_k = key if totp_base_key is None else totp_base_key
        salt = _totp_salt(base_k, epoch_ms, totp_step)
        key_hash = hashlib.pbkdf2_hmac("sha256", key_bytes, salt, 100000, dklen=32)

    if use_hmac:
        if len(body) < 32:
            raise AbracadabraDecryptError("Error Decrypting. HMAC Mismatch.")
        expected_mac = body[-32:]
        body = body[:-32]
        actual_mac = _hmac.new(key_hash, body, hashlib.sha256).digest()
        if not _hmac.compare_digest(expected_mac, actual_mac):
            raise AbracadabraDecryptError("Error Decrypting. HMAC Mismatch.")

    return _aes256_ctr_xor(key_hash, iv, body)


def _mgf1_sha256(seed: bytes, mask_len: int) -> bytes:
    out = bytearray()
    iterations = (mask_len + 31) // 32
    for counter in range(iterations):
        out.extend(hashlib.sha256(seed + counter.to_bytes(4, "big")).digest())
    return bytes(out[:mask_len])


def _de_aont(cipher: bytes) -> bytes:
    n = len(cipher)
    if n < 2:
        return cipher
    mid = n // 2
    left = bytearray(cipher[:mid])
    right = bytearray(cipher[mid:])
    for _ in range(4):
        left, right = right, left
        mask = _mgf1_sha256(bytes(right), len(left))
        for i in range(len(left)):
            left[i] ^= mask[i]
    return bytes(left) + bytes(right)


# ============================================================================
# 5. 转轮逆混淆与汉字逆映射（文言文/稀释 + 传统模式）
# ============================================================================
class _RoundObfus:
    LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    LETTERS_R1 = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    LETTERS_R2 = "FbPoDRStyJKAUcdahfVXlqwnOGpHZejzvmrBCigQILxkYMuWTEsN"
    LETTERS_R3 = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    NUMSYM = "0123456789+/="
    NUMSYM_R1 = "1234567890+/="
    NUMSYM_R2 = "5=0764+389/12"
    NUMSYM_R3 = "1234567890+/="

    _L_R1_IDX = {c: i for i, c in enumerate(LETTERS_R1)}
    _L_R2_IDX = {c: i for i, c in enumerate(LETTERS_R2)}
    _L_R3_IDX = {c: i for i, c in enumerate(LETTERS_R3)}
    _N_R1_IDX = {c: i for i, c in enumerate(NUMSYM_R1)}
    _N_R2_IDX = {c: i for i, c in enumerate(NUMSYM_R2)}
    _N_R3_IDX = {c: i for i, c in enumerate(NUMSYM_R3)}

    def __init__(self, key: str) -> None:
        self.ctrl = hashlib.sha256(key.encode("utf-8")).digest()
        self.reset()

    def reset(self) -> None:
        self.flip = 0
        self.lo1 = self.lo2 = self.lo3 = 0
        self.no1 = self.no2 = self.no3 = 0

    def step(self) -> None:
        if self.flip == 32:
            self.flip = 0
        cnum = self.ctrl[self.flip] % 10
        if cnum == 0:
            cnum = 10
        if cnum % 2 == 0:
            self.lo1 = (self.lo1 + 6) % 52
            self.no1 = (self.no1 + 6) % 13
            self.lo2 = (self.lo2 - cnum) % 52
            self.no2 = (self.no2 - cnum) % 13
            s3 = (cnum // 2) + 1
            self.lo3 = (self.lo3 + s3) % 52
            self.no3 = (self.no3 + s3) % 13
        else:
            self.lo1 = (self.lo1 - 3) % 52
            self.no1 = (self.no1 - 3) % 13
            self.lo2 = (self.lo2 + cnum) % 52
            self.no2 = (self.no2 + cnum) % 13
            s3 = (cnum + 7) // 2
            self.lo3 = (self.lo3 - s3) % 52
            self.no3 = (self.no3 - s3) % 13
        self.flip += 1

    def decode_char(self, ch: str) -> str:
        idx = self._L_R3_IDX.get(ch)
        if idx is not None:
            c1 = self.LETTERS[(idx - self.lo3) % 52]
            c2 = self.LETTERS[(self._L_R2_IDX[c1] - self.lo2) % 52]
            return self.LETTERS[(self._L_R1_IDX[c2] - self.lo1) % 52]
        idx = self._N_R3_IDX.get(ch)
        if idx is not None:
            c1 = self.NUMSYM[(idx - self.no3) % 13]
            c2 = self.NUMSYM[(self._N_R2_IDX[c1] - self.no2) % 13]
            return self.NUMSYM[(self._N_R1_IDX[c2] - self.no1) % 13]
        return NULL_STR


class _RoundObfusOld:
    LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    NUMSYM = "1234567890+=_-/?.>,<|`~!@#$%^&*(){}[];:"

    def __init__(self, key: str) -> None:
        self.ctrl = hashlib.sha256(key.encode("utf-8")).digest()
        self.flip = 0
        self.lr1 = self.LETTERS
        self.lr2 = "FbPoDRStyJKAUcdahfVXlqwnOGpHZejzvmrBCigQILxkYMuWTEsN"
        self.lr3 = self.LETTERS
        self.nr1 = self.NUMSYM
        self.nr2 = "~3{8}_-$[6(2^&#5|1*%0,<9:`+@7/?.>4=];!)"
        self.nr3 = self.NUMSYM

    @staticmethod
    def _rot_r(s: str, n: int) -> str:
        return s[n:] + s[:n]

    @staticmethod
    def _rot_l(s: str, n: int) -> str:
        return s[len(s) - n :] + s[: len(s) - n]

    def step(self) -> None:
        if self.flip == 32:
            self.flip = 0
        cnum = self.ctrl[self.flip] % 10
        if cnum == 0:
            cnum = 10
        if cnum % 2 == 0:
            self.lr1 = self._rot_r(self.lr1, 6)
            self.nr1 = self._rot_r(self.nr1, 6)
            self.lr2 = self._rot_l(self.lr2, cnum * 2)
            self.nr2 = self._rot_l(self.nr2, cnum * 2)
            s3 = (cnum // 2) + 1
            self.lr3 = self._rot_r(self.lr3, s3)
            self.nr3 = self._rot_r(self.nr3, s3)
        else:
            self.lr1 = self._rot_l(self.lr1, 3)
            self.nr1 = self._rot_l(self.nr1, 3)
            self.lr2 = self._rot_r(self.lr2, cnum)
            self.nr2 = self._rot_r(self.nr2, cnum)
            s3 = (cnum + 7) // 2
            self.lr3 = self._rot_l(self.lr3, s3)
            self.nr3 = self._rot_l(self.nr3, s3)
        self.flip += 1

    def decode_char(self, ch: str) -> str:
        idx1 = self.lr3.find(ch)
        if idx1 != -1:
            idx1_1 = self.lr2.find(self.LETTERS[idx1])
            idx1_2 = self.lr1.find(self.LETTERS[idx1_1])
            return self.LETTERS[idx1_2]
        idx2 = self.nr3.find(ch)
        if idx2 != -1:
            idx2_1 = self.nr2.find(self.NUMSYM[idx2])
            idx2_2 = self.nr1.find(self.NUMSYM[idx2_1])
            return self.NUMSYM[idx2_2]
        return NULL_STR


def _wenyan_demap(ciphertext: str, key: str) -> Union[str, List[Tuple[bool, int, str, int]]]:
    """文言/稀释密文逆映射为 Base64 字符串或灵活分段切片列表。"""
    # 1. 定向繁简归一 + 跳过标点与非载荷字（与 OpenCC hk->cn 单字转换等价）
    payload_chars: List[str] = []
    for ch in ciphertext:
        if ch in PUNCTUATION_SKIP or ch in (NULL_STR, "\n", "\t"):
            continue
        mapped = HK_TO_CN_PAYLOAD_TABLE.get(ch, ch)
        if mapped in WENYAN_INVERSE_TABLE:
            payload_chars.append(mapped)

    rotor = _RoundObfus(key)
    rotor.step()

    temp_str = ""
    marker_counter = -1
    flex_counter = -1
    flex_target = -1
    flex_marker_temp = ""
    flex_segments: List[Tuple[bool, int, str, int]] = []

    size = len(payload_chars)
    i = 0
    while i < size:
        ch = payload_chars[i]
        raw_sym = WENYAN_INVERSE_TABLE.get(ch)
        if raw_sym is None:
            raise AbracadabraDecryptError("Bad Input.")
        decoded = rotor.decode_char(raw_sym)
        if decoded == NULL_STR:
            raise AbracadabraDecryptError("Bad Input.")

        if marker_counter >= 8:
            flex_marker_temp = temp_str[-8:]
            temp_str = temp_str[:-8]
            len_to_end, _, _, _, _ = _unpack_flexible_config(
                _decode_base64_strict(flex_marker_temp), key
            )
            flex_target = len_to_end
            flex_counter = 0
            marker_counter = -1

        if flex_counter == flex_target and flex_counter != -1:
            _, msg_id, serial_no, use_aont, _ = _unpack_flexible_config(
                _decode_base64_strict(flex_marker_temp), key
            )
            flex_segments.append((use_aont, msg_id, temp_str, serial_no))
            marker_counter = -1
            flex_counter = -1
            flex_target = -1
            flex_marker_temp = ""
            rotor.reset()
            temp_str = ""
            rotor.step()
            continue

        temp_str += decoded

        if -1 < marker_counter < 8:
            marker_counter += 1

        if temp_str.endswith(FLEXIBLE_TRANSFER_MAGIC):
            if marker_counter > -1:
                raise AbracadabraDecryptError("Bad Input.")
            marker_counter += 1
            temp_str = temp_str[:-2]

        if flex_counter > -1 and flex_counter < flex_target:
            flex_counter += 1

        rotor.step()
        i += 1

        if i >= size:
            if marker_counter >= 8:
                flex_marker_temp = temp_str[-8:]
                temp_str = temp_str[:-8]
                len_to_end, _, _, _, _ = _unpack_flexible_config(
                    _decode_base64_strict(flex_marker_temp), key
                )
                flex_target = len_to_end
                flex_counter = 0
                marker_counter = -1
            if flex_counter == flex_target and flex_counter != -1:
                _, msg_id, serial_no, use_aont, _ = _unpack_flexible_config(
                    _decode_base64_strict(flex_marker_temp), key
                )
                flex_segments.append((use_aont, msg_id, temp_str, serial_no))
                marker_counter = -1
                flex_counter = -1
                flex_target = -1
                flex_marker_temp = ""
                rotor.reset()
                temp_str = ""
                rotor.step()
                continue

    return flex_segments if flex_segments else temp_str


def _dec_single_base64(
    b64_str: str,
    key: str,
    totp_epoch: Optional[int],
    totp_base_key: Optional[str],
    skip_decompress: bool = False,
) -> bytes:
    adv_marker = False
    pos = b64_str.find(ADVANCED_ENC_MAGIC)
    if pos != -1:
        b64_str = b64_str[:pos] + b64_str[pos + 2 :]
        adv_marker = True

    raw = _decode_base64_strict(b64_str)
    if adv_marker:
        if len(raw) < 1:
            raise AbracadabraDecryptError("Error Decoding. Bad Input or Incorrect Key.")
        adv_cfg = _unpack_advanced_byte(raw[-1])
        plain = _decrypt_payload(
            raw[:-1],
            key,
            advanced_cfg=adv_cfg,
            totp_epoch=totp_epoch,
            totp_base_key=totp_base_key,
        )
    else:
        plain = _decrypt_payload(raw, key, advanced_cfg=None)

    if not skip_decompress:
        plain = _decompress(plain)

    if not _check_luhn_bit(plain):
        raise AbracadabraDecryptError("Error Decrypting. Checksum Mismatch.")
    return plain[:-1]


# ============================================================================
# 6. 对外公开解密接口
# ============================================================================
def decrypt_wenyan(
    ciphertext: Union[str, bytes],
    key: str = "ABRACADABRA",
    *,
    totp_epoch: Optional[int] = None,
    totp_base_key: Optional[str] = None,
    output_type: str = "TEXT",
) -> Union[str, bytes, List[str], List[bytes]]:
    """解密魔曰文言文 / 稀释 / 高级加密 / 灵活分段密文。"""
    if isinstance(ciphertext, (bytes, bytearray)):
        text = bytes(ciphertext).decode("utf-8")
    else:
        text = str(ciphertext)

    demapped = _wenyan_demap(text, key)

    if isinstance(demapped, list):
        # 灵活分段传输：按 MessageID 归类（升序匹配 JS Object.values），按 SerialNumber 排序
        groups: Dict[int, List[Tuple[bool, int, str, int]]] = {}
        for seg in demapped:
            groups.setdefault(seg[1], []).append(seg)

        results_bytes: List[bytes] = []
        for msg_id in sorted(groups.keys()):
            row = sorted(groups[msg_id], key=lambda item: item[3])
            use_aont = False
            chunks: List[bytes] = []
            for seg_aont, _, seg_b64, serial_no in row:
                if seg_aont:
                    use_aont = True
                try:
                    chunks.append(
                        _dec_single_base64(
                            seg_b64,
                            key,
                            totp_epoch=totp_epoch,
                            totp_base_key=totp_base_key,
                            skip_decompress=seg_aont,
                        )
                    )
                except AbracadabraDecryptError as exc:
                    raise AbracadabraDecryptError(
                        f"MessageID={msg_id}, SerialNumber={serial_no}: {exc}"
                    ) from exc
            merged = b"".join(chunks)
            if use_aont:
                if len(merged) > 1:
                    merged = _de_aont(merged)
                merged = _decompress(merged)
            results_bytes.append(merged)

        if output_type.upper() == "BYTES":
            return results_bytes
        return [b.decode("utf-8", errors="replace") for b in results_bytes]

    plain_bytes = _dec_single_base64(
        demapped,
        key,
        totp_epoch=totp_epoch,
        totp_base_key=totp_base_key,
        skip_decompress=False,
    )
    if output_type.upper() == "BYTES":
        return plain_bytes
    return plain_bytes.decode("utf-8", errors="replace")


def decrypt_old(
    ciphertext: Union[str, bytes],
    key: str = "ABRACADABRA",
    *,
    output_type: str = "TEXT",
) -> Union[str, bytes]:
    """解密魔曰传统模式（OldInput）密文。"""
    if isinstance(ciphertext, (bytes, bytearray)):
        text = bytes(ciphertext).decode("utf-8")
    else:
        text = str(ciphertext)

    # 等价于 preCheck_OLD + OldMapper.deMap 清理标志位与空白
    filtered = [
        ch
        for ch in text
        if ch not in SIG_DECRYPT_JP
        and ch not in SIG_DECRYPT_CN
        and ch not in (NULL_STR, " ", "\n", "\t")
    ]
    rotor = _RoundObfusOld(key)
    rotor.step()
    b64_chars: List[str] = []
    for ch in filtered:
        raw_sym = OLD_INVERSE_TABLE.get(ch)
        if raw_sym is None:
            raise AbracadabraDecryptError("Bad Input. Not a valid legacy ciphertext.")
        decoded = rotor.decode_char(raw_sym)
        if decoded == NULL_STR:
            raise AbracadabraDecryptError("Bad Input. Not a valid legacy ciphertext.")
        b64_chars.append(decoded)
        rotor.step()

    raw = _decode_base64_strict("".join(b64_chars))
    plain = _decrypt_payload(raw, key, advanced_cfg=None)
    plain = _decompress(plain)

    if _check_luhn_bit(plain):
        plain = plain[:-1]
    elif len(plain) >= 3 and plain[-3:] == b"\x02\x02\x02":
        plain = plain[:-3]
    else:
        raise AbracadabraDecryptError("Error Decrypting. Checksum Mismatch.")

    if output_type.upper() == "BYTES":
        return plain
    return plain.decode("utf-8", errors="replace")


def decrypt_bear(ciphertext: str) -> str:
    """解密与熊论道（熊曰加密，2020 年后算法）密文。"""
    if not ciphertext or len(ciphertext) < 2:
        raise AbracadabraDecryptError("损坏的熊曰密文")
    rev = {ch: idx for idx, ch in enumerate(XIONGYUE_DICT)}
    vals: List[int] = []
    for ch in reversed(ciphertext[1:]):
        idx = rev.get(ch)
        if idx is None:
            raise AbracadabraDecryptError(f"非法的熊曰密文字符: {ch}")
        vals.append(idx)

    b = 0
    n = 0
    v = -1
    out = bytearray()
    for val in vals:
        if v < 0:
            v = val
        else:
            v += val * 91
            b |= v << n
            n += 13 if (v & 8191) > 88 else 14
            while True:
                out.append(b & 255)
                b >>= 8
                n -= 8
                if n <= 7:
                    break
            v = -1
    if v + 1:
        out.append((b | (v << n)) & 255)

    try:
        pt_bytes = zlib.decompress(bytes(out), -zlib.MAX_WBITS)
        return pt_bytes.decode("utf-8")
    except Exception as exc:
        raise AbracadabraDecryptError("损坏的熊曰密文") from exc


def decrypt(
    ciphertext: Union[str, bytes],
    key: str = "ABRACADABRA",
    *,
    totp_epoch: Optional[int] = None,
    totp_base_key: Optional[str] = None,
    output_type: str = "TEXT",
) -> Union[str, bytes, List[str], List[bytes]]:
    """默认解密入口（等价于 decrypt_wenyan）。"""
    return decrypt_wenyan(
        ciphertext,
        key=key,
        totp_epoch=totp_epoch,
        totp_base_key=totp_base_key,
        output_type=output_type,
    )


def decrypt_auto(
    ciphertext: str,
    key: str = "ABRACADABRA",
    *,
    totp_epoch: Optional[int] = None,
    totp_base_key: Optional[str] = None,
    output_type: str = "TEXT",
) -> Union[str, bytes, List[str], List[bytes]]:
    """按 传统模式 → 文言/稀释 → 熊曰 的顺序自动探测并解密。"""
    # 传统模式严格检查整串字符。文言模式会跳过非载荷字，可能对传统密文的子集误判成功。
    errors: List[str] = []
    for name, fn in (
        (
            "old",
            lambda: decrypt_old(ciphertext, key=key, output_type=output_type),
        ),
        (
            "wenyan",
            lambda: decrypt_wenyan(
                ciphertext,
                key=key,
                totp_epoch=totp_epoch,
                totp_base_key=totp_base_key,
                output_type=output_type,
            ),
        ),
        ("bear", lambda: decrypt_bear(ciphertext)),
    ):
        try:
            return fn()
        except Exception as exc:
            errors.append(f"{name}: {exc}")
    raise AbracadabraDecryptError("All decryption modes failed -> " + " | ".join(errors))


def _main(argv: Optional[List[str]] = None) -> int:
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Abracadabra（魔曰）Python 最小化解密工具")
    parser.add_argument("text", nargs="?", help="待解密的密文字符串（省略时从 stdin 读取）")
    parser.add_argument("-k", "--key", default="ABRACADABRA", help="解密密钥（默认 ABRACADABRA）")
    parser.add_argument(
        "-m",
        "--mode",
        choices=("wenyan", "old", "bear", "auto"),
        default="wenyan",
        help="解密模式（默认 wenyan）",
    )
    parser.add_argument("-f", "--file", help="从 UTF-8 文件读取密文")
    parser.add_argument("--totp-base-key", default=None, help="自定义 TOTP BaseKey")
    parser.add_argument("--totp-epoch", type=int, default=None, help="自定义 TOTP Unix 毫秒时间戳")
    parser.add_argument("--base64-bytes", action="store_true", help="按原始字节解密并以 Base64 输出")
    args = parser.parse_args(argv)

    if args.file:
        with open(args.file, "r", encoding="utf-8") as fh:
            cipher = fh.read()
    elif args.text is not None:
        cipher = args.text
    else:
        cipher = sys.stdin.read()

    out_type = "BYTES" if args.base64_bytes else "TEXT"
    if args.mode == "wenyan":
        res = decrypt_wenyan(
            cipher,
            key=args.key,
            totp_epoch=args.totp_epoch,
            totp_base_key=args.totp_base_key,
            output_type=out_type,
        )
    elif args.mode == "old":
        res = decrypt_old(cipher, key=args.key, output_type=out_type)
    elif args.mode == "bear":
        res = decrypt_bear(cipher)
    else:
        res = decrypt_auto(
            cipher,
            key=args.key,
            totp_epoch=args.totp_epoch,
            totp_base_key=args.totp_base_key,
            output_type=out_type,
        )

    if isinstance(res, list):
        for item in res:
            if isinstance(item, bytes):
                print(base64.b64encode(item).decode("ascii"))
            else:
                print(item)
    elif isinstance(res, bytes):
        print(base64.b64encode(res).decode("ascii"))
    else:
        print(res)
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
