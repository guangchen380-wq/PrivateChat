-- 仅在数据卷首次初始化时执行一次。
-- 自动化测试使用独立的 privatechat_test 库，测试数据不会进入开发库。
CREATE DATABASE privatechat_test;
