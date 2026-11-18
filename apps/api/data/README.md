# 数据文件

## common-passwords.txt

注册和修改密码时拒绝的常见弱密码清单（规则 P-04）。

- 来源：[SecLists](https://github.com/danielmiessler/SecLists) `Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt`（英国国家网络安全中心发布的 10 万条常用密码），取自提交 `0247dfd46495df842868b2ab6a2cce0c75709215`。
- 许可证：MIT，见 `common-passwords.LICENSE`。
- 处理：只保留 10–128 位、由可打印 ASCII 字符组成的条目（更短的密码已被长度规则拒绝），转为小写并去重，共 9113 条。检查时不区分大小写。
