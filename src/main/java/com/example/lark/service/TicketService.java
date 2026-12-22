package com.example.lark.service;

import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;
import com.example.lark.entity.Ticket;
import com.example.lark.vo.TicketDetailVO;

public interface TicketService extends IService<Ticket> {

    /** 工单池：未分配的待处理工单 */
    IPage<Ticket> poolPage(Integer pageNum, Integer pageSize, String keyword, String type);

    /** 我处理的：group=active 处理中，done 已关闭 */
    IPage<Ticket> myPage(Long userId, String group,
                         Integer pageNum, Integer pageSize, String keyword, String type);

    /** 详情 + 流转记录 */
    TicketDetailVO detail(Long id);

    /** 接单（抢单） */
    void claim(Long id, Long userId, String username);

    /** 转派 */
    void transfer(Long id, Long operatorId, String operatorName,
                  Long targetHandlerId, String remark);

    /** 关闭 */
    void close(Long id, Long operatorId, String operatorName, String remark);
}
